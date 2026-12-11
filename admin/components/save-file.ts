/** Offers `blob` to the partner as a file named `name`. */
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  // In the page while clicked: Safari ignores a link that is not.
  document.body.append(link);
  link.click();
  link.remove();
  // Not at once: some browsers would cancel the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
