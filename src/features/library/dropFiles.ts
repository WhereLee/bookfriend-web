export const ACCEPTED_BOOK_PATTERN = /\.(txt|md)$/i;

export type DropSelection = {

  file: File | null;

  extraValid: number;

  rejected: string[];
};


export function pickDroppedFile(
  files: ArrayLike<File> | null | undefined,
): DropSelection {
  const list = Array.from(files ?? []);
  const valid: File[] = [];
  const rejected: string[] = [];
  for (const file of list) {
    if (ACCEPTED_BOOK_PATTERN.test(file.name)) valid.push(file);
    else rejected.push(file.name);
  }
  return {
    file: valid[0] ?? null,
    extraValid: Math.max(0, valid.length - 1),
    rejected,
  };
}


export function dropNotice(selection: DropSelection): string {
  const parts: string[] = [];
  if (selection.rejected.length > 0) {
    parts.push("现在只支持 .txt 或 .md。");
  }
  if (selection.extraValid > 0) {
    const kept = selection.file ? `「${selection.file.name}」` : "";
    parts.push(
      `一次只能放一本书：已选中${kept}，其余 ${selection.extraValid} 个文件不会上传。`,
    );
  }
  return parts.join(" ");
}
