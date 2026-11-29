"""修改 index.html 或規範文件後，提醒依 ui-spec 流程驗證（每個檔案每次對話只提醒一次）"""
import json, os, sys, tempfile

data = json.load(sys.stdin)
path = (data.get('tool_input') or {}).get('file_path', '')
name = os.path.basename(path)
if name == 'index.html':
    msg = '已修改介面（index.html）：提交前依 ui-spec skill 流程 A 驗證——跑 tools/ui-audit.cjs、人工判讀截圖、產生修改前後對照圖，回報時列出尚未驗證的項目。'
elif path.replace('\\', '/').endswith('docs/ui-spec.md'):
    msg = '已修改介面規範：依 ui-spec skill 流程 B，規範修改須先經使用者同意，並在第六節覆核紀錄記下版本與變更。'
else:
    sys.exit(0)
flag = os.path.join(tempfile.gettempdir(), f"ironaudit-ui-{data.get('session_id', 'x')}-{name}")
if os.path.exists(flag):
    sys.exit(0)
open(flag, 'w').close()
print(json.dumps({'hookSpecificOutput': {'hookEventName': 'PostToolUse', 'additionalContext': msg}}, ensure_ascii=False))
