export function homeTitleParts(title: string) {
  const accent = /crear y expresar|(?<= )\S+$/iu.exec(title);
  if (!accent) return [title, '', ''] as const;
  return [
    title.slice(0, accent.index),
    accent[0],
    title.slice(accent.index + accent[0].length),
  ] as const;
}
