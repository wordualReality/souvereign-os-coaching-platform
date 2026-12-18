import { youtubeId } from "@/lib/youtube";

export function Video({ url, title }: { url: string | null; title: string }) {
  const id = youtubeId(url);
  if (id) {
    return (
      <div className="video">
        <iframe src={"https://www.youtube-nocookie.com/embed/" + id} title={title} loading="lazy"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
      </div>
    );
  }
  if (url) return <p><a href={url} target="_blank" rel="noreferrer">Material öffnen</a></p>;
  return null;
}
