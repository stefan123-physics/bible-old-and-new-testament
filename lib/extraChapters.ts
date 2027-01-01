/**
 * Psalm 151 is in this edition of the World English Bible, but it is not one of
 * the usual 150 Psalms. It stays readable, is marked as extra, and is left out
 * of every chapter count, so the 66 books add up to the usual 1,189 chapters.
 */
const EXTRA_CHAPTER_IDS = new Set(['PSA.151'])

export const PSALM_151_NOTE =
  'Psalm 151 is an extra psalm. It is not one of the 150 Psalms in Hebrew, Protestant and Catholic Bibles, but many Orthodox Bibles include it.'

export function isExtraChapter(chapterId: string): boolean {
  return EXTRA_CHAPTER_IDS.has(chapterId)
}

/** The number of chapters, without the extra ones. */
export function countChapters(chapters: ReadonlyArray<{ id: string }>): number {
  return chapters.filter((chapter) => !isExtraChapter(chapter.id)).length
}
