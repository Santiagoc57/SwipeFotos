// Local analysis of temporary files created by the native host.
import Foundation
import Vision
import AVFoundation
import AppKit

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

func audio(_ asset: AVAsset, _ track: AVAssetTrack, _ folder: URL) throws -> Bool {
    let reader = try AVAssetReader(asset: asset)
    reader.timeRange = CMTimeRange(start: .zero, duration: CMTime(seconds: 30, preferredTimescale: 600))
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: [
        AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 16000, AVNumberOfChannelsKey: 1,
        AVLinearPCMBitDepthKey: 16, AVLinearPCMIsBigEndianKey: false,
        AVLinearPCMIsFloatKey: false, AVLinearPCMIsNonInterleaved: false
    ])
    guard reader.canAdd(output) else { return false }
    reader.add(output)
    guard reader.startReading() else { return false }
    var pcm = Data()
    while let sample = output.copyNextSampleBuffer(), let buffer = CMSampleBufferGetDataBuffer(sample) {
        let count = CMBlockBufferGetDataLength(buffer)
        var bytes = [UInt8](repeating: 0, count: count)
        guard CMBlockBufferCopyDataBytes(buffer, atOffset: 0, dataLength: count, destination: &bytes) == noErr else { return false }
        pcm.append(contentsOf: bytes)
        if pcm.count >= 960000 { break }
    }
    guard !pcm.isEmpty else { return false }
    try pcm.prefix(960000).write(to: folder.appendingPathComponent("clip.pcm"))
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
    let ok = track.flatMap { try? audio(asset, $0, folder) } ?? false
    return ["duration": duration, "dark": !times.isEmpty && black == times.count, "times": times, "audio": ok, "hasAudio": track != nil]
}

let args = CommandLine.arguments
do {
    let result: Any
    if args[1] == "ocr" {
        result = try args.dropFirst(2).map { try text(URL(fileURLWithPath: $0)) }
    } else {
        result = try sample(URL(fileURLWithPath: args[2]))
    }
    FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: result))
} catch { fputs(String(describing: error), stderr); exit(1) }
