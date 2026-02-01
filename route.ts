import { NextRequest, NextResponse } from "next/server";

// Instagram URL validation
function isValidInstagramUrl(url: string): boolean {
  const patterns = [
    /^https?:\/\/(www\.)?instagram\.com\/p\/[\w-]+\/?/,
    /^https?:\/\/(www\.)?instagram\.com\/reel\/[\w-]+\/?/,
    /^https?:\/\/(www\.)?instagram\.com\/stories\/[\w-]+\/[\d]+\/?/,
    /^https?:\/\/(www\.)?instagram\.com\/tv\/[\w-]+\/?/,
    /^https?:\/\/(www\.)?instagram\.com\/[\w.]+\/?$/,
  ];
  return patterns.some((pattern) => pattern.test(url));
}

// Extract shortcode from Instagram URL
function extractShortcode(url: string): string | null {
  const match = url.match(/\/(p|reel|tv)\/([A-Za-z0-9_-]+)/);
  return match ? match[2] : null;
}

export async function POST(request: NextRequest) {
  try {
    const { url, type } = await request.json();

    if (!url) {
      return NextResponse.json(
        { error: "URL is required" },
        { status: 400 }
      );
    }

    if (!isValidInstagramUrl(url)) {
      return NextResponse.json(
        { error: "Invalid Instagram URL. Please provide a valid Instagram post, reel, story, or IGTV link." },
        { status: 400 }
      );
    }

    const shortcode = extractShortcode(url);

    // Method 1: Using Instagram's oEmbed API (for public posts)
    try {
      const oembedUrl = `https://api.instagram.com/oembed/?url=${encodeURIComponent(url)}`;
      const oembedResponse = await fetch(oembedUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
      });

      if (oembedResponse.ok) {
        const oembedData = await oembedResponse.json();
        
        return NextResponse.json({
          success: true,
          data: {
            title: oembedData.title || "Instagram Media",
            author: oembedData.author_name,
            authorUrl: oembedData.author_url,
            thumbnail: oembedData.thumbnail_url,
            thumbnailWidth: oembedData.thumbnail_width,
            thumbnailHeight: oembedData.thumbnail_height,
            type: type || "media",
            shortcode,
            originalUrl: url,
          },
        });
      }
    } catch (oembedError) {
      console.error("oEmbed error:", oembedError);
    }

    // Method 2: Scraping approach (fallback)
    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.5",
        },
      });

      if (!response.ok) {
        throw new Error("Failed to fetch Instagram page");
      }

      const html = await response.text();

      // Try to extract video URL from meta tags
      const videoMatch = html.match(/<meta property="og:video" content="([^"]+)"/);
      const imageMatch = html.match(/<meta property="og:image" content="([^"]+)"/);
      const titleMatch = html.match(/<meta property="og:title" content="([^"]+)"/);
      const descMatch = html.match(/<meta property="og:description" content="([^"]+)"/);

      const mediaUrl = videoMatch?.[1] || imageMatch?.[1];
      const isVideo = !!videoMatch?.[1];

      if (mediaUrl) {
        return NextResponse.json({
          success: true,
          data: {
            mediaUrl,
            isVideo,
            thumbnail: imageMatch?.[1],
            title: titleMatch?.[1] || "Instagram Media",
            description: descMatch?.[1],
            type: isVideo ? "video" : "image",
            shortcode,
            originalUrl: url,
          },
        });
      }

      // Extract from JSON data in page
      const jsonMatch = html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/);
      if (jsonMatch) {
        try {
          const jsonData = JSON.parse(jsonMatch[1]);
          return NextResponse.json({
            success: true,
            data: {
              mediaUrl: jsonData.video?.contentUrl || jsonData.image,
              isVideo: !!jsonData.video,
              thumbnail: jsonData.thumbnailUrl || jsonData.image,
              title: jsonData.name || "Instagram Media",
              description: jsonData.description,
              author: jsonData.author?.name,
              type: jsonData.video ? "video" : "image",
              shortcode,
              originalUrl: url,
            },
          });
        } catch (e) {
          // JSON parse error, continue
        }
      }

    } catch (scrapeError) {
      console.error("Scraping error:", scrapeError);
    }

    // If all methods fail, return info for manual download
    return NextResponse.json({
      success: true,
      data: {
        message: "Direct download not available. Instagram may require login for this content.",
        originalUrl: url,
        shortcode,
        type,
        manualDownload: true,
        instructions: [
          "1. Open the Instagram link in your browser",
          "2. If logged in, right-click on the video/image",
          "3. Select 'Save video as...' or 'Save image as...'"
        ]
      },
    });

  } catch (error) {
    console.error("Download API error:", error);
    return NextResponse.json(
      { error: "Failed to process the request. Please try again." },
      { status: 500 }
    );
  }
}
