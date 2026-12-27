export function csv(text: string) {
  // rows from psql --csv
  const rows: string[][] = [];
  let row: string[] = [],
    f = "",
    inq = false,
    any = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inq) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          f += '"';
          i++;
        } else inq = false;
      } else f += c;
    } else if (c === '"') {
      inq = true;
      any = true;
    } else if (c === ",") {
      row.push(f);
      f = "";
      any = true;
    } else if (c === "\n") {
      row.push(f);
      rows.push(row);
      row = [];
      f = "";
      any = false;
    } else if (c !== "\r") {
      f += c;
      any = true;
    }
  }
  if (any || f) {
    row.push(f);
    rows.push(row);
  }
  return rows;
}
