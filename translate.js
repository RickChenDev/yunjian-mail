const path = require("node:path");
let ready,
  queue = Promise.resolve();
async function run(text) {
  if (!text?.trim()) throw Error("没有可翻译的正文");
  if (text.length > 30000)
    throw Error("正文过长，请选中需要翻译的段落后再点击翻译");
  const { env, pipeline } = require("@huggingface/transformers");
  env.allowRemoteModels = false;
  env.localModelPath = path.join(__dirname, "models") + path.sep;
  env.useFSCache = false;
  const model = await (ready ??= pipeline(
    "translation",
    "Xenova/opus-mt-en-zh",
    {
      device: "cpu",
      dtype: "q8",
      local_files_only: true,
      session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
    },
  ).catch((e) => {
    ready = null;
    throw e;
  }));
  const lines = text
    .replace(/\r/g, "")
    .split(/(\n+|https?:\/\/[^\s<>]+|[\w.+-]+@[\w.-]+\.[A-Za-z]+)/i);
  const result = [];
  for (const [i, line] of lines.entries()) {
    if (i % 2 || !/[a-z]{2}/i.test(line)) {
      result.push(line);
      continue;
    }
    result.push(line.match(/^\s*/)[0]);
    let left = line.trim();
    while (left.length) {
      let n = left.length;
      if (n > 460) {
        const head = left.slice(0, 460);
        n =
          Math.max(
            head.lastIndexOf(". "),
            head.lastIndexOf("? "),
            head.lastIndexOf("! "),
          ) + 1;
        if (n < 140) n = head.lastIndexOf(" ");
        if (n < 120) n = 460;
      }
      const part = left.slice(0, n).trim();
      left = left.slice(n).trim();
      if (!part) continue;
      const [value] = await model(part, {
        max_new_tokens: Math.min(380, part.length * 2 + 24),
        num_beams: 1,
        repetition_penalty: 1.1,
      });
      result.push(value.translation_text);
    }
    result.push(line.match(/\s*$/)[0]);
  }
  return result.join("");
}
function translate(text) {
  const job = queue.then(() => run(text));
  queue = job.catch(() => {});
  return job;
}
module.exports = { translate };
