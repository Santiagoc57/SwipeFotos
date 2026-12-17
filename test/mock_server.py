"""Servidor de prueba: imita la cuadrícula de búsqueda de Google Fotos.

Uso:  python3 test/mock_server.py   (y abre http://localhost:8765/search/carros)

- /search/...            → página falsa con 300 fotos, cuadrícula virtualizada
- /googleusercontent/... → imagen SVG generada (cualquier sufijo de tamaño)
- /content.js, /content.css → los archivos de la extensión
"""
import http.server, os, re, socketserver

ROOT = os.path.dirname(os.path.abspath(__file__))
EXT = os.path.join(ROOT, "..", "extension")
PORT = int(os.environ.get("PORT", 8765))


_cache = {}
PICSUM_IDS = [1071, 1072, 111, 133, 183, 10, 1015, 1016, 1018, 1036, 1039, 1043, 1044, 1047, 1050, 1067, 1069, 1074, 1076, 1080]


def mock_image(n):
    """Fotos "reales" (picsum) y basura generada (chats, memes, documentos)."""
    if n in _cache:
        return _cache[n]
    import io, urllib.request
    from PIL import Image, ImageDraw, ImageFont
    try:
        font = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 26)
        small = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 18)
    except Exception:
        font = small = ImageFont.load_default()
    if n % 3 == 0:
        kind = (n // 3) % 3
        if kind == 0:  # captura de chat
            im = Image.new("RGB", (400, 600), "#ece5dd"); d = ImageDraw.Draw(im)
            d.rectangle([0, 0, 400, 60], fill="#075e54"); d.text((20, 18), f"Grupo Familia {n}", fill="white", font=font)
            for i in range(7):
                me = i % 2; x = 150 if me else 10
                d.rectangle([x, 80 + i * 70, x + 240, 130 + i * 70], fill="#dcf8c6" if me else "white")
                d.text((x + 10, 95 + i * 70), ["Hola!", "Ya llegaste?", "Mira este video", "jajaja", "Buenas noches", "Ok", "Te llamo"][i], fill="black", font=small)
        elif kind == 1:  # meme
            im = Image.new("RGB", (500, 500), (40 + n % 200, 90, 160)); d = ImageDraw.Draw(im)
            d.ellipse([150, 140, 350, 340], fill="#f2c94c")
            d.text((30, 20), "CUANDO ES LUNES", fill="white", font=font)
            d.text((30, 440), "Y TODAVIA NO ES VIERNES", fill="white", font=font)
        else:  # documento
            im = Image.new("RGB", (420, 560), "white"); d = ImageDraw.Draw(im)
            d.text((20, 20), f"FACTURA No. {1000 + n}", fill="black", font=font)
            for i in range(20):
                d.text((20, 70 + i * 23), f"Producto {i + 1} ..... $ {(i * 3517 + n) % 90000}", fill="black", font=small)
        buf = io.BytesIO(); im.save(buf, "JPEG", quality=85); data = buf.getvalue()
    else:
        pid = PICSUM_IDS[n % len(PICSUM_IDS)]
        req = urllib.request.Request(f"https://picsum.photos/id/{pid}/400/300", headers={"User-Agent": "swipe-fotos-test"})
        data = urllib.request.urlopen(req, timeout=20).read()
        if n % 7 == 0 or n % 11 == 0:  # algunas borrosas (múltiplos de 7) y oscuras (de 11)
            from PIL import ImageFilter, ImageEnhance
            im = Image.open(io.BytesIO(data)).convert("RGB")
            im = im.filter(ImageFilter.GaussianBlur(6)) if n % 7 == 0 else ImageEnhance.Brightness(im).enhance(0.12)
            buf = io.BytesIO(); im.save(buf, "JPEG", quality=85); data = buf.getvalue()
    _cache[n] = data
    return data


class H(http.server.BaseHTTPRequestHandler):
    def send(self, body, ctype):
        b = body.encode() if isinstance(body, str) else body
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(b)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        p = self.path.split("?")[0]
        if p.startswith("/googleusercontent/"):
            n = int(re.search(r"/(\d+)", p).group(1))
            return self.send(mock_image(n), "image/jpeg")
        if p.startswith("/ext/"):
            f = os.path.normpath(os.path.join(EXT, p[5:]))
            if not f.startswith(os.path.normpath(EXT)) or not os.path.isfile(f):
                self.send_response(404); self.end_headers(); return
            types = {".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm",
                     ".css": "text/css", ".html": "text/html; charset=utf-8", ".json": "application/json"}
            with open(f, "rb") as fh:
                return self.send(fh.read(), types.get(os.path.splitext(f)[1], "application/octet-stream"))
        if p.startswith("/test/"):
            with open(os.path.join(ROOT, os.path.basename(p)), "rb") as fh:
                return self.send(fh.read(), "text/html; charset=utf-8")
        if p in ("/content.js", "/content.css"):
            with open(os.path.join(EXT, p[1:]), "rb") as f:
                return self.send(f.read(), "text/javascript" if p.endswith(".js") else "text/css")
        with open(os.path.join(ROOT, "mock.html"), "rb") as f:
            return self.send(f.read(), "text/html; charset=utf-8")

    def log_message(self, *a):
        pass


socketserver.ThreadingTCPServer.allow_reuse_address = True
with socketserver.ThreadingTCPServer(("127.0.0.1", PORT), H) as s:
    print(f"Mock en http://localhost:{PORT}/search/carros", flush=True)
    s.serve_forever()
