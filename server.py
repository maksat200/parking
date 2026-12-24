from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse
from pathlib import Path
import json, sqlite3, csv, io
import database as db

STATIC=Path(__file__).resolve().parent/"static"
class Handler(BaseHTTPRequestHandler):
    def send(self, status, body, mime):
        self.send_response(status); self.send_header("Content-Type",mime)
        self.send_header("Content-Length",str(len(body))); self.end_headers(); self.wfile.write(body)
    def json(self,status,obj): self.send(status,json.dumps(obj,ensure_ascii=False).encode(),"application/json; charset=utf-8")
    def do_GET(self):
        path=urlparse(self.path).path
        try:
            if path=="/api/state": return self.json(200,db.snapshot())
            if path=="/api/report.csv":
                s=db.snapshot(); out=io.StringIO(); w=csv.writer(out,delimiter=";")
                w.writerow(["ID","Зона","Место","Автомобиль","Въезд UTC","Оплата UTC","Сумма, руб.","Способ"])
                import datetime
                def date(t): return datetime.datetime.fromtimestamp(t,datetime.timezone.utc).isoformat() if t else ""
                for r in s["reservations"]:
                    if r["paid_at"]: w.writerow([r["id"],r["zone"],r["code"],r["plate"],date(r["entered"]),date(r["paid_at"]),f'{r["amount_cents"]/100:.2f}',r["method"]])
                return self.send(200,("\ufeff"+out.getvalue()).encode(),"text/csv; charset=utf-8")
            files={"/":("index.html","text/html"),"/app.js":("app.js","text/javascript"),"/style.css":("style.css","text/css")}
            if path not in files: return self.json(404,{"error":"Страница не найдена"})
            name,mime=files[path]; self.send(200,(STATIC/name).read_bytes(),mime+"; charset=utf-8")
        except Exception as e: print(e); self.json(500,{"error":"Ошибка сервера"})
    def do_POST(self):
        try:
            if self.path!="/api/action": return self.json(404,{"error":"Не найдено"})
            size=int(self.headers.get("Content-Length",0))
            if size>16384: return self.json(413,{"error":"Слишком большой запрос"})
            d=json.loads(self.rfile.read(size)); db.perform(d.get("action"),d)
            self.json(200,{"ok":True})
        except (ValueError,sqlite3.IntegrityError,TypeError) as e:
            msg=str(e)
            if "UNIQUE constraint" in msg: msg="Такая запись уже существует или место занято"
            elif "FOREIGN KEY" in msg: msg="Связанная запись не найдена"
            elif "CHECK constraint" in msg: msg="Проверьте значения полей"
            self.json(400,{"error":msg})
        except Exception as e: print(e); self.json(500,{"error":"Ошибка сервера"})
if __name__=="__main__":
    import argparse
    p=argparse.ArgumentParser(); p.add_argument("--port",type=int,default=8000); args=p.parse_args()
    db.init()
    server=ThreadingHTTPServer(("127.0.0.1",args.port),Handler)
    print(f"Паркинг: http://127.0.0.1:{args.port}",flush=True)
    try: server.serve_forever()
    except KeyboardInterrupt: server.server_close()
