"""請 Gemini 獨立覆核文件（規範覆核的協作方）
用法：GEMINI_API_KEY=... python3 tools/gemini-review.py <提示詞檔> <輸出檔>
- 金鑰只從環境變數讀取，不得寫入任何檔案或提交。
- 依序嘗試模型；回應 402（額度用完）、429（超過配額）、503（忙碌）、404（不再提供）時換下一個。
- 用串流（SSE）接收，避免長回覆時連線被切斷；只保留正式內容，不含思考過程。"""
import json, os, sys, time, urllib.request

MODELS = ['gemini-3.1-pro-preview', 'gemini-4-neon', 'gemini-3-flash-preview', 'gemini-3.8-flash', 'gemini-3.5-flash-lite']
prompt_file, out_file = sys.argv[1:3]
key = os.environ['GEMINI_API_KEY']
body = json.dumps({'contents': [{'role': 'user', 'parts': [{'text': open(prompt_file, encoding='utf8').read()}]}],
                   'generationConfig': {'temperature': 0.2, 'maxOutputTokens': 16000}}).encode()
for model in MODELS:
    for attempt in range(2):
        try:
            req = urllib.request.Request(f'https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse',
                                         data=body, headers={'Content-Type': 'application/json', 'x-goog-api-key': key})
            parts = []
            with urllib.request.urlopen(req, timeout=600) as r:
                for line in r:
                    line = line.decode('utf8').strip()
                    if line.startswith('data:'):
                        c = json.loads(line[5:]).get('candidates', [{}])[0]
                        parts += [p.get('text', '') for p in c.get('content', {}).get('parts', []) if not p.get('thought')]
            text = ''.join(parts)
            if len(text) < 200: raise RuntimeError('回覆過短（可能只有思考過程）')
            open(out_file, 'w', encoding='utf8').write(f'<!-- model: {model} -->\n{text}')
            print('OK', model, len(text)); sys.exit(0)
        except Exception as e:
            code = getattr(e, 'code', '')
            print('FAIL', model, code, str(e)[:80], flush=True)
            if code in (402, 404): break  # 額度用完或模型下架，直接換下一個
            time.sleep(20)
sys.exit('所有模型都失敗')
