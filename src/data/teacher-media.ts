/**
 * Real faces and voices, dropped in as plain files — no code change needed.
 *
 *   public/teachers/<teacher-id>.jpg     portrait, square, about 800 × 800 px, under ~200 KB (.webp/.jpeg/.png also work)
 *   public/teachers/<teacher-id>.mp3     a 30-second recitation (.m4a/.ogg also work), under ~600 KB
 *   public/teachers/<teacher-id>.mp4     an optional 30–45 second introduction (.webm also works), shown on the profile page
 *
 * <teacher-id> is the id in src/data/people.ts (omneya-ali, sara-ahmed, nour-hassan). A teacher with no file
 * keeps the initials card; nothing is shown for media that does not exist. Checked when the site is built.
 */
import fs from 'node:fs';
import path from 'node:path';

export interface TeacherMedia {
  photo?: string;
  audio?: { src: string; type: string };
  video?: { src: string; type: string };
}

const DIR = path.join(process.cwd(), 'public', 'teachers');
const PHOTO = ['webp', 'jpg', 'jpeg', 'png'];
const AUDIO: Record<string, string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg' };
const VIDEO: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm' };

const has = (file: string) => fs.existsSync(path.join(DIR, file));
const firstOf = (id: string, exts: string[]) => exts.find((e) => has(`${id}.${e}`));

export function teacherMedia(id: string): TeacherMedia {
  const photo = firstOf(id, PHOTO);
  const audio = firstOf(id, Object.keys(AUDIO));
  const video = firstOf(id, Object.keys(VIDEO));
  return {
    photo: photo ? `/teachers/${id}.${photo}` : undefined,
    audio: audio ? { src: `/teachers/${id}.${audio}`, type: AUDIO[audio] } : undefined,
    video: video ? { src: `/teachers/${id}.${video}`, type: VIDEO[video] } : undefined,
  };
}
