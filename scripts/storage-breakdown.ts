import fs from "fs";
import path from "path";

const root = process.cwd();

function getDirStats(dirPath: string): { bytes: number; files: number } {
  let bytes = 0;
  let files = 0;

  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      try {
        if (entry.isDirectory()) {
          const sub = getDirStats(fullPath);
          bytes += sub.bytes;
          files += sub.files;
        } else if (entry.isFile()) {
          const stat = fs.statSync(fullPath);
          bytes += stat.size;
          files += 1;
        }
      } catch {}
    }
  } catch {}

  return { bytes, files };
}

function main() {
  const topEntries = fs.readdirSync(root, { withFileTypes: true });
  const results: Array<{ name: string; bytes: number; mb: string; files: number }> = [];
  let totalBytes = 0;
  let totalFiles = 0;

  let rootFilesBytes = 0;
  let rootFilesCount = 0;

  for (const entry of topEntries) {
    const fullPath = path.join(root, entry.name);
    if (entry.isDirectory()) {
      const stats = getDirStats(fullPath);
      results.push({
        name: entry.name + "/",
        bytes: stats.bytes,
        mb: (stats.bytes / (1024 * 1024)).toFixed(2),
        files: stats.files,
      });
      totalBytes += stats.bytes;
      totalFiles += stats.files;
    } else if (entry.isFile()) {
      try {
        const stat = fs.statSync(fullPath);
        rootFilesBytes += stat.size;
        rootFilesCount += 1;
      } catch {}
    }
  }

  results.push({
    name: "[Root Files]",
    bytes: rootFilesBytes,
    mb: (rootFilesBytes / (1024 * 1024)).toFixed(2),
    files: rootFilesCount,
  });
  totalBytes += rootFilesBytes;
  totalFiles += rootFilesCount;

  results.sort((a, b) => b.bytes - a.bytes);

  console.log("=== PROJECT STORAGE BREAKDOWN ===");
  console.table(
    results.map((r) => ({
      Directory: r.name,
      "Size (MB)": r.mb,
      Files: r.files,
    }))
  );
  console.log(
    `Total Project Size: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB (${(
      totalBytes /
      (1024 * 1024 * 1024)
    ).toFixed(3)} GB), Total Files: ${totalFiles}`
  );
}

main();

