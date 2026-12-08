// Game art is not stored in this repo: data keeps only paths (from Enka.Network), and the host is configurable.
// Point NEXT_PUBLIC_IMAGE_BASE at your own copy (e.g. "/img" with files in public/img) to self-host.
const BASE = process.env.NEXT_PUBLIC_IMAGE_BASE ?? "https://enka.network";

export const imageUrl = (path?: string) => (path ? BASE + path : undefined);
