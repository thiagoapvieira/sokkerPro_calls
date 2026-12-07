import asyncio, json, os, sys, time, wave
import aiohttp
from dotenv import load_dotenv
load_dotenv("/root/pro/calls/.env")
URL = os.getenv("SONIOX_URL", "wss://stt-rt.soniox.com/transcribe-websocket")

async def run(model, path):
    w = wave.open(path); sr = w.getframerate(); pcm = w.readframes(w.getnframes())
    async with aiohttp.ClientSession() as s:
        async with s.ws_connect(URL, headers={"Authorization": f"Bearer {os.environ['SONIOX_API_KEY']}"}) as ws:
            await ws.send_str(json.dumps({"model": model,
                "audio_format": "pcm_s16le", "sample_rate": sr, "num_channels": 1,
                "language_hints": ["en"], "enable_endpoint_detection": True}))
            t0 = time.time(); chunk = sr * 2 // 10  # 100 ms
            async def send():
                for i in range(0, len(pcm), chunk):
                    await ws.send_bytes(pcm[i:i+chunk]); await asyncio.sleep(0.1)
                await ws.send_str(json.dumps({"type": "finalize"}))
                await asyncio.sleep(1.5)
                await ws.send_str("")  # end of audio: Soniox wants an empty text frame
            st = asyncio.create_task(send())
            final = ""; n = 0; first = None
            async for m in ws:
                d = json.loads(m.data)
                if d.get("error_code"): print("ERRO", d); break
                for t in d.get("tokens", []):
                    if first is None and t["text"].strip(): first = time.time() - t0
                    if t.get("is_final"): final += t["text"]
                n += 1
                if d.get("finished"): break
            await st
            print(f"{URL}\n{model}: {n} respostas, 1º texto em {first:.2f}s\n  final: {final!r}")

for model in sys.argv[1:]:
    asyncio.run(run(model, "alice.wav"))
