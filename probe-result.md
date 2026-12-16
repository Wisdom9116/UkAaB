# free-model probe
run: 49932109127
commit: d3b88bc04c0a26fddc6dfc9a7d4aeb6bd7b3a5ed

```
PROBE start
PROBE 0 | GET models list | HTTP 200 | 173ms | ct=application/json; charset=utf-8 | [{"name":"openai-fast","description":"GPT-6 Luna, no reasoning (Azure)","reasoning":true,"tier":"anonymous","community":false,"input_modalities":["text"],"output_modalities":["text"],"tools":true,"aliases":["openai","gpt-oss","gpt-oss-20b",
PROBE 1 | POST /openai model=openai | HTTP 400 | 487ms | ct=application/json; charset=utf-8 | {"success":false,"error":{"message":"Invalid model or alias: \"openai/gpt-6-luna:classic\". Must be a valid model name or alias.","code":"BAD_REQUEST","timestamp":"2026-12-16T23:29:04.197Z"},"status":400}
PROBE 2 | POST /openai model=openai-fast | HTTP 400 | 1692ms | ct=application/json; charset=utf-8 | {"success":false,"error":{"message":"Invalid model or alias: \"openai/gpt-6-luna:classic\". Must be a valid model name or alias.","code":"BAD_REQUEST","timestamp":"2026-12-16T23:30:17.757Z"},"status":400}
PROBE 3 | POST /openai model=mistral | HTTP 402 | 309ms | ct=application/json; charset=utf-8 | {"status":402,"success":false,"error":{"code":"FREE_LIMIT","message":"Free limit reached: 1 reply every 45 seconds per network. Retry after 44s, or get unlimited replies with a Pollinations API key at https://enter.pollinations.ai/?ref=text
PROBE 4 | POST /openai model=llama | HTTP 402 | 229ms | ct=application/json; charset=utf-8 | {"status":402,"success":false,"error":{"code":"FREE_LIMIT","message":"Free limit reached: 1 reply every 45 seconds per network. Retry after 44s, or get unlimited replies with a Pollinations API key at https://enter.pollinations.ai/?ref=text
PROBE 5 | POST /openai stream=true | FAILED TimeoutError | 20002ms | The operation was aborted due to timeout
PROBE 6 | GET plain text | HTTP 402 | 336ms | ct=text/plain; charset=utf-8 | Free limit reached: 1 reply every 45 seconds per network. Please wait 68 seconds or [get unlimited replies](https://enter.pollinations.ai/?ref=text), then try again. If you're using someone else's app, ask whoever runs it to switch to a Pol
PROBE 7 | POST hackclub | HTTP 404 | 270ms | ct=text/html | <!doctype html> <html lang="en"> <head> <meta charset="utf-8" /> <meta name="viewport" content="width=device-width, initial-scale=1" /> <meta name="text-scale" content="scale" /> <link rel="icon" type="image/svg+xml" href="../favicon.svg" /
PROBE end
```
