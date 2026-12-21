// Local analysis of temporary files created by the native host.
import Foundation
import Vision
import AVFoundation
import AudioToolbox
import AppKit

// Aggregate technical indicators only. Neither landmarks nor crops leave this process.
func eyeOpening(_ points: [CGPoint]) -> Double? {
    guard points.count >= 5 else { return nil }
    var width: CGFloat = 0, axis = CGPoint.zero
    for a in points {
        for b in points {
            let d = hypot(a.x-b.x, a.y-b.y)
            if d > width { width = d; axis = CGPoint(x:(a.x-b.x)/d, y:(a.y-b.y)/d) }
        }
    }
    guard width >= 16 else { return nil }
    let normal = points.map { $0.x * axis.y - $0.y * axis.x }
    return Double((normal.max()! - normal.min()!)/width)
}

// Require both eyes to agree. A wink or a borderline measurement is inconclusive.
func eyesClosed(_ left: Double, _ right: Double) -> Bool? {
    if max(left,right) < 0.14 { return true }
    if min(left,right) > 0.22 { return false }
    return nil
}

func focus(_ crop: CGImage) -> Int? {
    let w = 96
    var pixels = [UInt8](repeating:0, count:w*w)
    return pixels.withUnsafeMutableBytes { raw -> Int? in
        guard let ctx = CGContext(data:raw.baseAddress, width:w, height:w, bitsPerComponent:8,
            bytesPerRow:w, space:CGColorSpaceCreateDeviceGray(), bitmapInfo:CGImageAlphaInfo.none.rawValue) else { return nil }
        ctx.interpolationQuality = .high
        ctx.draw(crop, in:CGRect(x:0,y:0,width:w,height:w))
        var total = 0
        for y in 12..<84 {
            for x in 12..<84 {
                let i = y*w+x
                let delta = 4*Int(raw[i])-Int(raw[i-1])-Int(raw[i+1])-Int(raw[i-w])-Int(raw[i+w])
                total += delta*delta
            }
        }
        return total/(72*72)
    }
}

func faces(_ url: URL) throws -> [String:Int] {
    guard let src = CGImageSourceCreateWithURL(url as CFURL,nil),
          let image = CGImageSourceCreateImageAtIndex(src,0,nil) else { throw NSError(domain:"image",code:1) }
    let request = VNDetectFaceLandmarksRequest()
    try VNImageRequestHandler(cgImage:image,options:[:]).perform([request])
    let observations = request.results ?? []
    var closed = 0, open = 0, measured = [Int]()
    let size = CGSize(width:image.width,height:image.height)
    for face in observations where face.confidence >= 0.65 {
        let box = VNImageRectForNormalizedRect(face.boundingBox,image.width,image.height)
        guard min(box.width,box.height) >= 96 else { continue }
        let rect = CGRect(x:box.minX,y:size.height-box.maxY,width:box.width,height:box.height)
        guard let crop = image.cropping(to:rect), let sharp = focus(crop) else { continue }
        measured.append(sharp)
        guard abs(face.yaw?.doubleValue ?? 0) < 0.45,
              let left = face.landmarks?.leftEye, let right = face.landmarks?.rightEye,
              let l = eyeOpening(left.pointsInImage(imageSize:size)),
              let r = eyeOpening(right.pointsInImage(imageSize:size)) else { continue }
        if let shut = eyesClosed(l,r) {
            if shut { closed += 1 } else { open += 1 }
        }
    }
    return ["version":1,"count":observations.count,"open":open,"closed":closed,
            "measured":measured.count,"sharp":measured.min() ?? 0]
}

func text(_ url: URL) throws -> [String: Any] {
    let request = VNRecognizeTextRequest()
    request.revision = VNRecognizeTextRequestRevision2
    request.usesCPUOnly = true
    request.recognitionLevel = .fast
    request.recognitionLanguages = ["es-ES", "en-US"]
    let handler = VNImageRequestHandler(url: url, options: [:])
    let codes = VNDetectBarcodesRequest()
    codes.symbologies = [.qr]
    try handler.perform([request])
    try? handler.perform([codes])
    let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    return ["text": String(lines.joined(separator: " ").prefix(4000)), "qr": !(codes.results ?? []).isEmpty]
}

// Decode from the file without initializing a playback device in Chrome's native host.
func audio(_ url: URL, _ folder: URL) throws -> Bool {
    var opened: ExtAudioFileRef?
    guard ExtAudioFileOpenURL(url as CFURL, &opened) == noErr, let file = opened else { return false }
    defer { ExtAudioFileDispose(file) }
    var format = AudioStreamBasicDescription(mSampleRate: 16000, mFormatID: kAudioFormatLinearPCM,
        mFormatFlags: kLinearPCMFormatFlagIsSignedInteger | kLinearPCMFormatFlagIsPacked,
        mBytesPerPacket: 2, mFramesPerPacket: 1, mBytesPerFrame: 2, mChannelsPerFrame: 1,
        mBitsPerChannel: 16, mReserved: 0)
    guard ExtAudioFileSetProperty(file, kExtAudioFileProperty_ClientDataFormat,
          UInt32(MemoryLayout.size(ofValue: format)), &format) == noErr else { return false }
    var pcm = Data()
    var buffer = [Int16](repeating: 0, count: 4096)
    while pcm.count < 960000 {
        var frames = UInt32(min(4096, (960000 - pcm.count) / 2))
        let status = buffer.withUnsafeMutableBytes { raw -> OSStatus in
            var list = AudioBufferList(mNumberBuffers: 1,
                mBuffers: AudioBuffer(mNumberChannels: 1, mDataByteSize: frames*2, mData: raw.baseAddress))
            return ExtAudioFileRead(file, &frames, &list)
        }
        guard status == noErr else { return false }
        if frames == 0 { break }
        buffer.withUnsafeBytes { pcm.append(contentsOf: $0.prefix(Int(frames)*2)) }
    }
    guard !pcm.isEmpty else { return false }
    try pcm.write(to: folder.appendingPathComponent("clip.pcm"))
    return true
}

func sample(_ url: URL) throws -> [String: Any] {
    let asset = AVURLAsset(url: url)
    let duration = asset.duration.seconds
    guard duration.isFinite, duration > 0 else { throw NSError(domain: "media", code: 1) }
    let generator = AVAssetImageGenerator(asset: asset)
    generator.appliesPreferredTrackTransform = true
    generator.requestedTimeToleranceBefore = .zero
    generator.requestedTimeToleranceAfter = .zero
    generator.maximumSize = CGSize(width: 512, height: 512)
    let folder = url.deletingLastPathComponent()
    var times = [Double]()
    var black = 0
    for fraction in [0.08, 0.30, 0.52, 0.74, 0.93] {
        var actual = CMTime.zero
        let time = CMTime(seconds: duration * fraction, preferredTimescale: 600)
        guard let frame = try? generator.copyCGImage(at: time, actualTime: &actual),
              actual.seconds.isFinite, !times.contains(actual.seconds),
              let jpg = NSBitmapImageRep(cgImage: frame).representation(using: .jpeg, properties: [.compressionFactor: 0.85]) else { continue }
        try jpg.write(to: folder.appendingPathComponent("\(times.count).jpg"))
        var sample = [UInt8](repeating: 0, count: 256)
        sample.withUnsafeMutableBytes { buffer in
            if let context = CGContext(data: buffer.baseAddress, width: 16, height: 16, bitsPerComponent: 8,
                bytesPerRow: 16, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) {
                context.draw(frame, in: CGRect(x: 0, y: 0, width: 16, height: 16))
                if buffer.filter({ $0 < 22 }).count >= 245 { black += 1 }
            }
        }
        times.append(actual.seconds)
    }
    let track = asset.tracks(withMediaType: .audio).first
    let ok = track != nil && ((try? audio(url, folder)) ?? false)
    return ["duration": duration, "dark": !times.isEmpty && black == times.count, "times": times, "audio": ok, "hasAudio": track != nil]
}

let args = CommandLine.arguments
do {
    let result: Any
    if args[1] == "faces" {
        result = try args.dropFirst(2).map { try faces(URL(fileURLWithPath: $0)) }
    } else if args[1] == "ocr" {
        result = try args.dropFirst(2).map { try text(URL(fileURLWithPath: $0)) }
    } else {
        result = try sample(URL(fileURLWithPath: args[2]))
    }
    FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: result))
} catch { fputs(String(describing: error), stderr); exit(1) }
