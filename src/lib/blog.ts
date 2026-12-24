import { getCollection } from "astro:content";

const categories: Record<string, string> = {
  album: "Album review",
  "artist-recommendation": "Artist",
  list: "List",
};

export async function getBlogPosts() {
  const posts = await getCollection("blog");
  return posts
    .sort((a, b) => b.data.date.localeCompare(a.data.date))
    .map((post) => {
      const { artist, title, date } = post.data;
      const [section] = post.id.split("/");
      // The archive has local timestamps without a timezone. Keep the original calendar day.
      const day = date.slice(0, 10);
      return {
        post,
        href: `/blog/${post.id}`,
        title: section === "album" && artist ? `${artist} – ${title}` : title,
        category: categories[section],
        day,
        dateLabel: new Date(day).toLocaleDateString("en-US", {
          dateStyle: "long",
          timeZone: "UTC",
        }),
      };
    });
}
