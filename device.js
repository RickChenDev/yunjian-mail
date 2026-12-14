const { endpoint, scope, identify, check } = require("./mail");
const qr = require("qrcode-generator");
const sleep = require("node:timers/promises").setTimeout;

async function start(client_id, signal) {
  check(
    /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(client_id),
    "应用 ID 格式不正确",
  );
  async function post(path, fields) {
    const r = await fetch(endpoint + path, {
      method: "POST",
      body: new URLSearchParams({ client_id, ...fields }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]),
    });
    return r.json();
  }
  const t = await post("devicecode", { scope });
  check(
    t.user_code && t.device_code && t.verification_uri,
    t.error_description || "微软未返回设备登录信息，请检查公共客户端配置",
  );
  const uri = new URL(t.verification_uri);
  check(
    uri.protocol === "https:" &&
      [
        "microsoft.com",
        "www.microsoft.com",
        "login.microsoftonline.com",
        "aka.ms",
      ].includes(uri.hostname),
    "无法确认微软验证地址",
  );
  const matrix = qr(0, "M");
  matrix.addData(uri.href);
  matrix.make();
  const expires = Date.now() + t.expires_in * 1000;
  async function poll() {
    let delay = (t.interval || 5) * 1000;
    while (Date.now() + delay < expires) {
      await sleep(delay, undefined, { signal });
      const token = await post("token", {
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        device_code: t.device_code,
      });
      if (token.error === "authorization_pending") continue;
      if (token.error === "slow_down") {
        delay += 5000;
        continue;
      }
      check(
        token.access_token && token.refresh_token,
        token.error_description || "授权未完成，请重试",
      );
      return identify({
        client_id,
        access: token.access_token,
        pass: token.refresh_token,
        until: Date.now() + token.expires_in * 1000 - 90000,
      });
    }
    throw Error("二维码已过期，请重新获取");
  }
  return { image: matrix.createDataURL(6, 24), code: t.user_code, poll };
}
module.exports = { start };
