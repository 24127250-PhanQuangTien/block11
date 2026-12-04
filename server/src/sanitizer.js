import sanitizeHtml from 'sanitize-html';

export const sanitizeConfig = {
  allowedTags: ['p', 'br', 'strong', 'em', 'ul', 'ol', 'li', 'a'],
  allowedAttributes: {
    a: ['href', 'name', 'target'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  transformTags: {
    a: (tagName, attribs) => {
      return {
        tagName: 'a',
        attribs: {
          ...attribs,
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      };
    },
  },
  exclusiveFilter: (frame) => {
    // Only allow http, https, mailto for 'a' href
    if (frame.tag === 'a' && frame.attribs.href) {
      const href = frame.attribs.href.trim().toLowerCase();
      if (
        !href.startsWith('http://') &&
        !href.startsWith('https://') &&
        !href.startsWith('mailto:')
      ) {
        return true; // exclude
      }
    }
    return false;
  },
};

export function sanitizeMessageContent(rawHtml) {
  const cleanHtml = sanitizeHtml(rawHtml || '', sanitizeConfig);
  // Extract plain text for validation/search
  const plainText = sanitizeHtml(cleanHtml, {
    allowedTags: [],
    allowedAttributes: {},
  }).trim();

  return {
    contentHtml: cleanHtml,
    contentText: plainText,
  };
}

export function formatMessageResponse(msg) {
  let imageUrl = null;
  if (msg.image && msg.image.storageKey) {
    imageUrl = `/uploads/${msg.image.storageKey}`;
  } else if (msg.imageId) {
    imageUrl = `/uploads/${msg.imageId}`; // fallback if image relation loaded differently
  }
  return {
    id: msg.id,
    roomId: msg.roomId,
    displayName: msg.displayName,
    clientMessageId: msg.clientMessageId,
    contentFormat: msg.contentFormat,
    contentVersion: msg.contentVersion,
    contentHtml: msg.contentHtml,
    imageUrl: imageUrl,
    createdAt: msg.createdAt,
  };
}
