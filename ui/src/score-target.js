// 反查只调用原综测计算器的 4 位小数结果，避免再次实现计分、舍入规则。
// 在 0–100 分的范围内按 0.01 分找能达到目标的最低综合素质分。
export function requiredQuality(core, gpa, target) {
  const value = String(target).normalize('NFKC').trim();
  if (!value) return '';
  if (!/^(?:[0-5](?:\.\d{0,4})?|\.\d{1,4})$/.test(value) || Number(value) > 5) {
    return '请输入 0 到 5 的目标分，最多保留 4 位小数。';
  }
  if (!Number.isFinite(gpa)) return '请先在学业水平中填入有效的 GPA。';
  const score = cents => core.calculate({ gpa, quality: cents / 100 }, 'direct').total;
  if (score(0) >= +value) return '按当前 GPA，学业贡献已达到目标分。';
  const ceiling = score(10000);
  if (ceiling < +value) return '综合素质满分时，当前 GPA 最多可得 ' + ceiling.toFixed(4) + ' 分。';
  let lo = 0, hi = 10000;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (score(mid) >= +value) hi = mid;
    else lo = mid;
  }
  return '综合素质至少需要 ' + (hi / 100).toFixed(2) + ' 分，对应综测 ' + score(hi).toFixed(4) + ' 分。';
}
