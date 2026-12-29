const minutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

// 与课表共用按开始时间排序的单日快照。重叠课程的结束时间取最晚值，避免误报空档。
export function dayBreaks(items) {
  let occupiedUntil = 0;
  return items.map(({ start, end }, index) => {
    const gap = minutes(start) - occupiedUntil;
    occupiedUntil = Math.max(occupiedUntil, minutes(end));
    if (!index || gap <= 0) return '';
    const hours = Math.floor(gap / 60);
    const rest = gap % 60;
    return [hours && hours + ' 小时', rest && rest + ' 分钟'].filter(Boolean).join(' ');
  });
}
