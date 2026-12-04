import sanitizeHtml from 'sanitize-html';

// Allowlist (spec §5 rule 4). Keep in sync with client/src/chat.js.
export const ALLOWED_TAGS = ['p', 'br', 'strong', 'em', 'ul', 'ol', 'li', 'a'];
const SAFE_HREF = /^(https?:|mailto:)/i;

export const sanitizeConfig = {
  allowedTags: ALLOWED_TAGS,
  allowedAttributes: {
    // `rel` and `target` must be listed: sanitize-html filters attributes AFTER transformTags.
    a: ['href', 'target', 'rel'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesAppliedToAttributes: ['href'],
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, attribs) => {
      const href = (attribs.href || '').trim();
      if (!SAFE_HREF.test(href)) {
        // Relative / javascript: / data: links: drop the link, keep its text
        // (span is not allowlisted, so sanitize-html removes the tag but keeps the children).
        return { tagName: 'span', attribs: {} };
      }
      return {
        tagName: 'a',
        attribs: { href, target: '_blank', rel: 'noopener noreferrer' },
      };
    },
  },
};

function decodeBasicEntities(text) {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&#x27;/gi, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/** Plain text derived from already-sanitized HTML (for the empty check and search). */
export function htmlToText(cleanHtml) {
  const withBreaks = cleanHtml.replace(/<br\s*\/?>|<\/(p|li)>/gi, '\n');
  const stripped = sanitizeHtml(withBreaks, { allowedTags: [], allowedAttributes: {} });
  return decodeBasicEntities(stripped)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

export function sanitizeMessageContent(rawHtml) {
  const contentHtml = sanitizeHtml(typeof rawHtml === 'string' ? rawHtml : '', sanitizeConfig);
  return { contentHtml, contentText: htmlToText(contentHtml) };
}

/** Single message shape for HTTP history, message:ack and message:new. Needs `include: { image: true }`. */
export function formatMessageResponse(msg) {
  return {
    id: msg.id,
    roomId: msg.roomId,
    displayName: msg.displayName,
    clientMessageId: msg.clientMessageId,
    contentFormat: msg.contentFormat,
    contentVersion: msg.contentVersion,
    contentHtml: msg.contentHtml,
    imageUrl: msg.image?.storageKey ? `/uploads/${msg.image.storageKey}` : null,
    createdAt: msg.createdAt,
  };
}
