import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

/** The whole project reference: the index page and every topic file under docs/reference/, as one text. */
export async function readProjectReference(root) {
  const topics = path.join(root, "docs", "reference");
  const names = (await readdir(topics)).filter((name) => name.endsWith(".md")).sort();
  const parts = await Promise.all([path.join(root, "docs", "PROJECT_REFERENCE.md"), ...names.map((name) => path.join(topics, name))].map((file) => readFile(file, "utf8")));
  return parts.join("\n");
}
