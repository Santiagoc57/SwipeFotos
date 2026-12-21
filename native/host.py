#!/usr/bin/python3 -I
"""Chrome native messaging <-> DigUp 0.6.2 worker. Optional, explicit advice uses advisor.py."""
import base64
import hashlib
import itertools
import json
import os
from pathlib import Path
import re
import math
import sqlite3
import statistics
import struct
import subprocess
import sys
import tempfile
import wave

HELPER = "/Applications/DigUp.app/Contents/Helpers/digup"
DIRECTORY = Path.home() / "Library/Application Support/SwipeFotos"
FRAME = struct.Struct("=I")
ROW = struct.Struct("<768f")
LIMIT = 8 * 1024 * 1024


def receive():
    size = sys.stdin.buffer.read(4)
    if len(size) != 4:
        return None
    length, = FRAME.unpack(size)
    if not 0 < length <= LIMIT:
        return None
    return json.loads(sys.stdin.buffer.read(length))


def send(obj):
    payload = json.dumps(obj, separators=(",", ":")).encode()
    sys.stdout.buffer.write(FRAME.pack(len(payload)) + payload)
    sys.stdout.buffer.flush()


class Model:
    process = None

    def start(self):
        if self.process and self.process.poll() is None:
            return
        if not os.access(HELPER, os.X_OK):
            raise ValueError("Instala DigUp en Aplicaciones y descarga el modelo.")
        self.process = subprocess.Popen([HELPER, "worker"], stdin=subprocess.PIPE,
                                        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        ready = json.loads(self.process.stdout.readline())
        info = ready.get("info", {})
        if not ready.get("ready") or info.get("dim") != 768 or info.get("model") != "google/embeddinggemma-2":
            self.close()
            raise ValueError("Revisa la instalación y el modelo de DigUp. Se requiere EmbeddingGemma 2.")
        self.source = "|".join(info[k] for k in ("model", "revision", "runtime", "dtype"))

    def embed(self, op, inputs):
        request = {"id": 1, "op": op, "inputs": inputs, "budget": 280}
        self.process.stdin.write(json.dumps(request).encode() + b"\n")
        self.process.stdin.flush()
        result = json.loads(self.process.stdout.readline())
        if not result.get("ok") or result.get("dim") != 768 or result.get("count") != len(inputs):
            raise ValueError("DigUp no pudo procesar el lote.")
        data = base64.b64decode(result["vectors"])
        if len(data) != ROW.size * len(inputs):
            raise ValueError("Respuesta de DigUp incompleta.")
        return [None if error else data[i*ROW.size:(i+1)*ROW.size]
                for i, error in enumerate(result["errors"])]

    def close(self):
        if self.process:
            self.process.stdin.close()
            try:
                self.process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait()
            self.process.stdout.close()
            self.process = None


def photo_id(value):
    if not isinstance(value, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,256}", value):
        raise ValueError("Identificador de foto inválido.")
    return value


def media(tool, *files):
    binary = DIRECTORY / "media"
    if not os.access(binary, os.X_OK):
        raise ValueError("Activa el análisis multimedia con python3 native/install.py en este Mac.")
    result = subprocess.run([binary, tool, *files], capture_output=True, timeout=60)
    if result.returncode:
        raise ValueError("El Mac no pudo leer este archivo.")
    return json.loads(result.stdout)


def video(db, model, account, msg):
    key = photo_id(msg["id"])
    if msg["op"] == "videoStart":
        model.clip = (account, key, bytearray())
        return {}
    a, k, content = getattr(model, "clip", (None, None, None))
    if (account, key) != (a, k):
        raise ValueError("Video incorrecto.")
    if msg["op"] == "videoPart":
        data = base64.b64decode(msg["data"], validate=True)
        if len(content)+len(data) > 64*1024*1024:
            del model.clip
            raise ValueError("El video supera 64 MiB.")
        content.extend(data)
        return {}
    del model.clip
    if content[4:8] != b"ftyp":
        raise ValueError("Formato de video no compatible.")
    model.start()
    with tempfile.TemporaryDirectory(prefix="swipe-media-") as directory:
        folder = Path(directory)
        path = folder / "clip.mp4"
        path.write_bytes(content)
        result = media("video", path)
        frames = [str(folder / f"{i}.jpg") for i in range(len(result["times"]))]
        vectors = model.embed("image", frames) if frames else []
        rows = [(account, model.source + "#frame:" + str(round(t, 2)), key, vec)
                for t, vec in zip(result["times"], vectors) if vec]
        count = len(rows)
        sound = False
        if result["audio"]:
            with wave.open(str(folder / "clip.wav"), "wb") as wav:
                wav.setparams((1, 2, 16000, 0, "NONE", ""))
                wav.writeframes((folder / "clip.pcm").read_bytes())
            audio, = model.embed("audio", [str(folder / "clip.wav")])
            if audio:
                rows.append((account, model.source + "#audio:0", key, audio))
                sound = True
        if not rows:
            raise ValueError("Sin escenas ni sonido accesibles.")
        tag = model.source + "#"
        with db:
            db.execute("DELETE FROM photos WHERE account=? AND id=? AND substr(source,1,?)=?",
                       (account, key, len(tag), tag))
            db.executemany("INSERT OR REPLACE INTO photos VALUES (?, ?, ?, ?)", rows)
        return {"frames": count, "sound": sound, "hasAudio": result["hasAudio"],
                "duration": result.get("duration"), "dark": result.get("dark",False),
                "videoHash": hashlib.sha256(content).hexdigest()}



def index_batch(db, model, account, items, analysis=None):
    if not isinstance(items, list) or not 1 <= len(items) <= 8:
        raise ValueError("Tamaño de lote inválido.")
    ids, paths = [], []
    with tempfile.TemporaryDirectory(prefix="swipe-fotos-") as folder:
        for item in items:
            key = photo_id(item["id"])
            data = item["dataUrl"]
            if not data.startswith("data:image/jpeg;base64,") or len(data) > 1000000:
                raise ValueError("Se esperaba una miniatura JPEG.")
            jpg = base64.b64decode(data.split(",", 1)[1], validate=True)
            if not jpg.startswith(b"\xff\xd8\xff"):
                raise ValueError("Miniatura inválida.")
            path = Path(folder) / f"{len(ids)}.jpg"
            path.write_bytes(jpg)
            ids.append(key)
            paths.append(str(path))
        if analysis == "faces":
            results = media("faces", *paths)
            if len(results) != len(ids) or not all(isinstance(it, dict) and it.get("version")==1 for it in results):
                raise ValueError("Actualiza el módulo multimedia de Swipe Fotos.")
            return {"faces": dict(zip(ids, results))}
        if analysis == "ocr":
            data = dict(zip(ids, media("ocr", *paths)))
            return {"texts": {k: v if isinstance(v, str) else v["text"] for k,v in data.items()},
                    "qrs": [k for k,v in data.items() if isinstance(v, dict) and v["qr"]]}
        vectors = model.embed("image", paths)
    rows = [(account, model.source, key, vector) for key, vector in zip(ids, vectors) if vector]
    with db:
        db.executemany("INSERT OR REPLACE INTO photos VALUES (?, ?, ?, ?)", rows)
    return {"indexed": [r[2] for r in rows]}


# Compare content prompts against ordinary photographs as a conservative baseline.
PROMPTS = {
    "photo": ["a photograph of people or family", "a simple drawing of geometric shapes on a solid background", "a landscape or a travel photograph",
              "a real photograph of food, objects, buildings, animals or cars"],
    "screenshot": ["a mobile phone screenshot of a chat conversation",
                   "a screenshot of an app, website or computer screen"],
    "document": ["a photo of a printed receipt, bill or invoice", "a scanned paper document with text"],
    "travel": ["vacation travel destinations, tourist landmarks and sightseeing", "tourists on holiday at a beach resort or mountain trail"],
    "junk": ["an internet meme with funny text", "a forwarded good morning greeting card with flowers and text"],
}


def classify(db, model, where, params, ids):
    if not isinstance(ids, list) or len(ids) > 300:
        raise ValueError("Demasiadas fotos.")
    if not hasattr(model, "labels"):
        prompts = [(key, "task: search result | query: " + text)
                   for key, texts in PROMPTS.items() for text in texts]
        vectors = model.embed("text", [text for key, text in prompts])
        model.labels = [(key, ROW.unpack(vec)) for (key, _), vec in zip(prompts, vectors) if vec]
    categories = {}
    for key in ids:
        hit = db.execute("SELECT vector" + where + " AND id=?", params + (photo_id(key),)).fetchone()
        if not hit:
            continue
        row = ROW.unpack(hit[0])
        scores = {}
        for label, vector in model.labels:
            score = sum(a*b for a, b in zip(row, vector))
            scores[label] = max(scores.get(label, -1), score)
        winner = max(scores, key=scores.get)
        categories[key] = winner if scores[winner] > scores["photo"] + 0.025 else "photo"
    return {"categories": categories}


def snapshot(db, account, msg):
    # Stable pages of small native messages. Restore is additive, scoped to the active account.
    if msg["op"] == "dump":
        cursor = max(0, int(msg.get("cursor", 0)))
        rows = db.execute("SELECT rowid,source,id,vector FROM photos WHERE account=? AND rowid>? ORDER BY rowid LIMIT 96",
                          (account, cursor)).fetchall()
        return {"rows": [[source, key, base64.b64encode(blob).decode()] for _, source, key, blob in rows],
                "cursor": rows[-1][0] if rows else 0}
    rows = msg["rows"]
    if not isinstance(rows, list) or len(rows) > 96:
        raise ValueError("Lote de respaldo inválido.")
    batch = []
    for source, key, encoded in rows:
        data = base64.b64decode(encoded, validate=True)
        if not isinstance(source, str) or len(source) > 512 or len(data) != ROW.size:
            raise ValueError("Vector de respaldo inválido.")
        batch.append((account, source, photo_id(key), data))
    with db:
        db.executemany("INSERT OR IGNORE INTO photos VALUES (?, ?, ?, ?)", batch)
    return {"processed": len(batch)}



def vault(model, account, msg):
    # Only the extension worker and recovery page use this protocol.
    folder = DIRECTORY / "Backups" / account
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    secret = DIRECTORY / ("recovery-" + account + ".key")
    op = msg["op"]
    if op == "vaultList":
        return {"copies": [{"slot": i, "time": int(path.stat().st_mtime*1000), "size": path.stat().st_size}
                            for i in range(3) if (path := folder / f"{i}.swipe").is_file()]}
    if op == "vaultOpen":
        slot = int(msg["slot"])
        if slot not in (0, 1, 2) or not secret.is_file():
            raise ValueError("No se encontró la copia o la clave de este Mac.")
        model.reader = (account, (folder / f"{slot}.swipe").open("rb"))
        return {"secret": secret.read_text()}
    if op == "vaultRead":
        a, f = model.reader
        if a != account:
            raise ValueError("Cuenta incorrecta.")
        data = f.read(384 * 1024)
        if not data:
            f.close()
        return {"data": base64.b64encode(data).decode()}
    if op == "vaultBegin":
        if not secret.exists():
            with secret.open("x") as f:
                os.chmod(secret, 0o600)
                f.write(base64.b64encode(os.urandom(32)).decode())
        model.writer = (account, tempfile.NamedTemporaryFile(dir=folder, suffix=".part"))
        return {"secret": secret.read_text()}
    a, f = model.writer
    if a != account:
        raise ValueError("Cuenta incorrecta.")
    if op == "vaultPart":
        data = base64.b64decode(msg["data"], validate=True)
        if not f.tell() and not data.startswith(b"SWIPE100"):
            raise ValueError("Formato de respaldo inválido.")
        f.write(data)
        return {}
    if op == "vaultFinish" and f.tell() == msg["size"] and f.tell() > 60:
        f.flush()
        os.fsync(f.fileno())
        for i in (1, 0):
            path = folder / f"{i}.swipe"
            if path.is_file():
                os.replace(path, folder / f"{i+1}.swipe")
        os.link(f.name, folder / "0.swipe")
        f.close()
        del model.writer
        return {}
    raise ValueError("Copia incompleta.")



def similar(db, where, params, key):
    # Primary image embeddings only, never video audio or another model/account.
    ref = db.execute("SELECT vector" + where + " AND id=?", params + (key,)).fetchone()
    if not ref or not ref[0] or len(ref[0]) != ROW.size:
        return {"indexed": False, "ids": []}
    query = ROW.unpack(ref[0])
    if not all(map(math.isfinite, query)) or not any(query):
        return {"indexed": False, "ids": []}
    # DigUp returns unit vectors. Their dot product is cosine similarity.
    ranked = []
    rows = db.execute("SELECT id,vector,source" + where + " AND id<>?", params + (key,))
    for other, _, scores in score_vectors(rows, [query]):
        score = scores[0]
        if math.isfinite(score):
            ranked.append((score, other))
    # Background similarity varies with the reference. Keep the high tail,
    # without discarding close copies in a library full of duplicates.
    cutoff = 0.76
    if len(ranked) >= 100:
        scores = [s for s, _ in ranked]
        cutoff = min(0.90, max(0.66, statistics.median(scores) + 2.25 * statistics.pstdev(scores)))
    hits = sorted((pair for pair in ranked if pair[0] >= cutoff), reverse=True)
    return {"indexed": True, "ids": [k for _, k in hits[:1000]]}


def accelerator():
    import ctypes as c
    lib = c.CDLL("/System/Library/Frameworks/Accelerate.framework/Accelerate")
    multiply = lib.cblas_sgemm
    multiply.restype = None
    multiply.argtypes = [c.c_int]*6 + [c.c_float, c.c_void_p, c.c_int, c.c_void_p, c.c_int,
                                        c.c_float, c.c_void_p, c.c_int]
    return lib, multiply


def score_vectors(rows, queries):
    """Stream bounded blocks, preserving SQL order and grouping of video frames."""
    import ctypes as c
    try:
        _, multiply = accelerator()
    except (OSError, AttributeError):
        multiply = None
    count = len(queries)
    weights = b"".join(ROW.pack(*v) for v in queries)
    rows = iter(rows)
    while True:
        block = list(itertools.islice(rows, 1024))
        if not block:
            return
        if any(not vec or len(vec) != ROW.size for _, vec, _ in block):
            raise ValueError("Índice dañado. Vuelve a indexar la biblioteca.")
        if not multiply:
            for key, vec, source in block:
                values = ROW.unpack(vec)
                yield key, source, [sum(map(float.__mul__, q, values)) for q in queries]
            continue
        scores = (c.c_float * (len(block)*count))()
        matrix = b"".join(v for _, v, _ in block)
        multiply(101, 111, 112, len(block), count, 768, 1,
                 matrix, 768, weights, 768, 0, scores, count)
        for i, (key, _, source) in enumerate(block):
            values = scores[i*count:(i+1)*count]
            # Keep the original exclusion semantics close to the zero boundary.
            for j in range(1, count):
                if abs(values[j]) < 1e-6:
                    values[j] = sum(map(float.__mul__, queries[j], ROW.unpack(block[i][1])))
            yield key, source, values


def image_neighbors(records):
    """Up to five direct neighbours per image, emitted once per unordered pair."""
    import ctypes as c
    if len(records) < 2:
        return []
    lib, multiply = accelerator()
    ptr, real = c.c_void_p, c.c_float
    maximum = lib.vDSP_maxvi
    maximum.restype = None
    maximum.argtypes = [ptr, c.c_long, c.POINTER(real), c.POINTER(c.c_ulong), c.c_ulong]
    rows = b"".join(data for _, data in records)
    origin = c.cast(c.c_char_p(rows), ptr).value
    n = len(records)
    step = min(256, max(16, 8000000 // n))
    scores = (real * (step * n))()
    value, pos = real(), c.c_ulong()
    pairs = {}
    for start in range(0, n, step):
        stop = min(start + step, n)
        multiply(101, 111, 112, stop-start, n, 768, 1,
                 origin + start*ROW.size, 768, origin, 768, 0, scores, n)
        for i in range(start, stop):
            base = (i-start)*n
            scores[base+i] = -2
            for _ in range(min(5, n-1)):
                maximum(c.byref(scores, base*c.sizeof(real)), 1, c.byref(value), c.byref(pos), n)
                if not 0.89 <= value.value <= 1.001 or pos.value >= n:
                    break
                j = pos.value
                scores[base+j] = -2
                edge = (records[min(i,j)][0], records[max(i,j)][0])
                pairs[edge] = round(value.value*10000)
    return [[a,b,v] for (a,b),v in pairs.items()]


def clip_neighbors(clips):
    # A scene must match the same instant in the other clip. Covers, audio
    # and duration alone are insufficient. Ignore partial or dark samples.
    import bisect
    clips.sort()
    durations = [v[0] for v in clips]
    pairs = []
    for i, (length, index, frames) in enumerate(clips):
        best = (0, None)
        for j in range(bisect.bisect_left(durations, length-min(1.5, length*.025)), i):
            other, earlier, reference = clips[j]
            common = frames.keys() & reference.keys()
            if len(common) < 3:
                continue
            scores = sorted(sum(map(float.__mul__, frames[t], reference[t])) for t in common)
            # Require 3/3, 4/4 or 4/5 independent matches.
            score = scores[1 if len(scores) == 5 else 0]
            if 0.89 <= score <= 1.001 and score > best[0]:
                best = score, earlier
        if best[1] is not None:
            pairs.append([best[1], index, round(best[0]*10000)])
    return pairs


def neighbors(db, model, account, msg):
    # Bound both sides of the native messaging channel. Ordinals refer only
    # to this request's ordered list, never to another account's records.
    state = getattr(model, "neighbors", None)
    if msg.get("start"):
        state = model.neighbors = {"account": account, "items": []}
    if not state or state["account"] != account:
        raise ValueError("Reinicia la comparación.")
    if "pairs" not in state:
        chunk = msg.get("items")
        if not isinstance(chunk, list) or len(chunk) > 10000 or len(state["items"])+len(chunk) > 100000:
            raise ValueError("Demasiados elementos para comparar.")
        for key, length in chunk:
            if length is not None and (type(length) not in (int, float) or not 0 < length < 1e7):
                raise ValueError("Duración inválida.")
            state["items"].append((photo_id(key), length))
        if not msg.get("finish"):
            return {"pending": True}
        model.start()
        positions = {key: i for i,(key, length) in enumerate(state["items"]) if length is None}
        images = [(positions[key], data) for key, data in db.execute(
            "SELECT id,vector FROM photos WHERE account=? AND source=?", (account, model.source))
            if key in positions and data and len(data) == ROW.size]
        images.sort()
        prefix = model.source + "#frame:"
        scenes = {key: (length, i, {}) for i, (key, length) in enumerate(state.pop("items")) if length is not None}
        if scenes:
            for key, tag, data in db.execute("SELECT id,source,vector FROM photos WHERE account=? AND source>=? AND source<?",
                                             (account, prefix, prefix+"~")):
                if key not in scenes or not data or len(data) != ROW.size:
                    continue
                length, _, frames = scenes[key]
                try:
                    fraction = float(tag[len(prefix):])/length
                except ValueError:
                    continue
                target = min((.08,.30,.52,.74,.93), key=lambda t: abs(t-fraction))
                if abs(target-fraction) < .07:
                    frames[target] = ROW.unpack(data)
        clips = [entry for entry in scenes.values() if len(entry[2]) >= 3]
        state.update(images=len(images), videos=len(clips), pairs=image_neighbors(images)+clip_neighbors(clips))
    page, state["pairs"] = state["pairs"][:20000], state["pairs"][20000:]
    if not state["pairs"]:
        model.neighbors = None
    return dict(images=state["images"], videos=state["videos"], pairs=page, more=bool(state["pairs"]))


def handle(db, model, msg):
    account = msg["scope"]
    if not re.fullmatch("[0-9a-f]{64}", account):
        raise ValueError("Se necesita una cuenta identificada.")
    op = msg["op"]
    if op in ("plan","vision","compare","diagnostics"):
        import importlib.util
        spec = importlib.util.spec_from_file_location("swipe_advisor", Path(__file__).with_name("advisor.py"))
        advisor = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(advisor)
        return advisor.handle(msg,DIRECTORY)
    if op != "search":
        model.ranking = None
    if op == "neighbors":
        return neighbors(db, model, account, msg)
    if op.startswith("vault"):
        return vault(model, account, msg)
    if op in ("dump", "restore"):
        return snapshot(db, account, msg)
    if op == "clear":
        with db:
            db.execute("DELETE FROM photos WHERE account=?", (account,))
        return {"count": 0}
    if op in ("videoStart", "videoPart", "videoEnd"):
        return video(db, model, account, msg)
    if op in ("ocr","faces"):
        return index_batch(db, model, account, msg["items"], op)
    if op not in ("status", "cached", "index", "search", "similar", "classify"):
        raise ValueError("Operación desconocida.")
    model.start()
    params = (account, model.source)
    where = " FROM photos WHERE account=? AND source=?"
    if op == "status":
        total = db.execute("SELECT count(*)" + where, params).fetchone()[0]
        return {"count": total, "model": "EmbeddingGemma 2", "dim": 768}
    if op == "similar":
        return similar(db, where, params, photo_id(msg["id"]))
    if op == "classify":
        return classify(db, model, where, params, msg["ids"])
    if op == "cached":
        ids = msg["ids"]
        if not isinstance(ids, list) or len(ids) > 500:
            raise ValueError("Demasiados identificadores.")
        sql = "SELECT 1" + where + " AND id=?"
        return {"ids": [key for key in ids if db.execute(sql, params + (photo_id(key),)).fetchone()]}
    if op == "index":
        return index_batch(db, model, account, msg["items"])
    text = msg["text"].strip()
    if not 1 <= len(text) <= 500:
        raise ValueError("Escribe una búsqueda de hasta 500 caracteres.")
    terms = msg.get("exclude", [])
    if not isinstance(terms, list) or len(terms) > 6 or any(
            not isinstance(t, str) or not 1 <= len(t) <= 80 for t in terms):
        raise ValueError("Usa hasta seis condiciones visuales de 80 caracteres.")
    lookup = (text, tuple(terms))
    offset = msg.get("offset", 0)
    if type(offset) is not int or offset < 0:
        raise ValueError("Posición de búsqueda inválida.")
    # One model per native port. Keep a stable ranking while indexing continues.
    if offset:
        cache = getattr(model, "ranking", None)
        if not cache or cache[:3] != (account, model.source, lookup):
            raise ValueError("Vuelve a buscar para actualizar los resultados.")
        return result_page(cache[3], offset)
    # Contrast each extra concept with the topic alone, for each image or frame.
    prompts = [text]
    if terms:
        prompts += ["a photo of " + text + " alone"]
        prompts += ["a photo of " + text + " with " + term for term in terms]
    vectors = model.embed("text", ["task: search result | query: " + p for p in prompts])
    if not all(vectors):
        raise ValueError("DigUp no pudo interpretar la búsqueda.")
    query = ROW.unpack(vectors[0])
    contrasts = []
    if terms:
        baseline = ROW.unpack(vectors[1])
        contrasts = [tuple(a-b for a,b in zip(ROW.unpack(v),baseline)) for v in vectors[2:]]
    prefix = model.source + "#"
    rows = db.execute("SELECT id,vector,source FROM photos WHERE account=? AND (source=? OR substr(source,1,?)=?) ORDER BY id",
                      params + (len(prefix), prefix))
    preferred = msg.get("prefer", [])
    if not isinstance(preferred, list) or len(preferred)>10000:
        raise ValueError("Demasiadas coincidencias de texto.")
    priority = {photo_id(k) for k in preferred}
    def matches():
        scored = score_vectors(rows, [query, *contrasts])
        for key, group in itertools.groupby(scored, lambda r: r[0]):
            best = None
            for _, source, values in group:
                if not all(map(math.isfinite, values)):
                    break
                if not source.startswith(prefix+"audio:") and any(v > 0 for v in values[1:]):
                    break
                hit = (values[0], source)
                best = hit if best is None else max(best, hit)
            else:
                yield best[0], key, best[1][len(prefix):]
    ranked = sorted(matches(), key=lambda hit: (hit[1] in priority, hit), reverse=True)
    model.ranking = (account, model.source, lookup, ranked)
    return {**result_page(ranked, 0), "filters": True}


def result_page(ranked, offset):
    best = ranked[offset:offset+120]
    return {"ids": [key for _,key,_ in best], "more": offset+len(best) < len(ranked),
            "moments": {key: tag for _,key,tag in best if tag}}


def main():
    os.umask(0o077)
    DIRECTORY.mkdir(mode=0o700, parents=True, exist_ok=True)
    db = sqlite3.connect(DIRECTORY / "digup.sqlite", timeout=10)
    db.execute("PRAGMA secure_delete=ON")
    db.execute("""CREATE TABLE IF NOT EXISTS photos (
        account TEXT, source TEXT, id TEXT, vector BLOB, PRIMARY KEY (account, source, id))""")
    model = Model()
    try:
        while True:
            msg = receive()
            if msg is None:
                break
            try:
                send({"ok": True, **handle(db, model, msg)})
            except ValueError as err:
                send({"ok": False, "error": str(err)[:200]})
            except Exception:
                model.close()
                send({"ok": False, "error": "No se pudo usar el motor o el índice local. Revisa DigUp."})
    finally:
        model.close()
        db.close()


if __name__ == "__main__":
    main()
