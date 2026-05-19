import React from 'react';

/**
 * RequestAccessCard
 *
 * Lab catalog tile. Visual design matches the Integration Library
 * "Pre-Built Connectors" marketplace tile pixel-for-pixel — styling
 * lives in LabValidation.css under the `.lab-catalog-card` namespace
 * so Labs doesn't depend on the `.integration-page` CSS scope.
 */

const DEFAULT_LOGO =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" rx="8" fill="%23e5e7eb"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-size="10" fill="%236b7280">CX</text></svg>';

// Normalize any incoming logo URL into something the <img> can render.
// Supports: absolute URLs, data URIs, backend-relative paths, and Google
// Drive share links (converted to the thumbnail endpoint that actually
// returns image bytes instead of an HTML interstitial).
const resolveLogoUrl = (logoUrl) => {
  if (!logoUrl) return null;
  if (logoUrl.includes('drive.google.com')) {
    const fileIdMatch = logoUrl.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (fileIdMatch) {
      return `https://drive.google.com/thumbnail?id=${fileIdMatch[1]}&sz=w1000`;
    }
    const idMatch = logoUrl.match(/[?&]id=([^&]+)/i);
    if (idMatch?.[1]) {
      return `https://drive.google.com/thumbnail?id=${idMatch[1]}&sz=w1000`;
    }
  }
  if (logoUrl.startsWith('http://') || logoUrl.startsWith('https://') || logoUrl.startsWith('data:')) {
    return logoUrl;
  }
  const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || window.location.origin;
  return `${API_BASE_URL}/${logoUrl.replace(/^\//, '')}`;
};

// Second-chance URL for Drive assets whose thumbnail endpoint failed.
const resolveDriveFallbackUrl = (url) => {
  const value = String(url || '').trim();
  if (!value) return '';
  const thumbnailMatch = value.match(/https?:\/\/drive\.google\.com\/thumbnail\?id=([^&]+)/i);
  if (thumbnailMatch?.[1]) {
    return `https://drive.google.com/uc?export=view&id=${thumbnailMatch[1]}`;
  }
  const fileMatch = value.match(/https?:\/\/drive\.google\.com\/file\/d\/([^/?#]+)/i);
  if (fileMatch?.[1]) {
    return `https://drive.google.com/uc?export=view&id=${fileMatch[1]}`;
  }
  return '';
};

const handleLogoLoadError = (event) => {
  const original = event.currentTarget.getAttribute('data-original-src') || '';
  const attemptedFallback = event.currentTarget.getAttribute('data-drive-fallback-applied') === 'true';
  if (!attemptedFallback) {
    const fallbackUrl = resolveDriveFallbackUrl(original || event.currentTarget.src);
    if (fallbackUrl && fallbackUrl !== event.currentTarget.src) {
      event.currentTarget.setAttribute('data-drive-fallback-applied', 'true');
      event.currentTarget.src = fallbackUrl;
      return;
    }
  }
  event.currentTarget.onerror = null;
  event.currentTarget.src = DEFAULT_LOGO;
};

const RequestAccessCard = ({ system, onRequestAccess, isRequesting, onImageClick }) => {
  const { id, name, category } = system;
  const logoUrl = resolveLogoUrl(system.logo_url);

  const handleImageClick = (e) => {
    e.stopPropagation();
    // Call the parent's image click handler
    if (onImageClick && logoUrl) {
      onImageClick(logoUrl, name);
    }
  };

  return (
    <div className="lab-catalog-card">
      <div className="lab-catalog-card__header">
        <div className="lab-catalog-card__logo-wrap">
          <img
            className="lab-catalog-card__logo"
            src={logoUrl || DEFAULT_LOGO}
            data-original-src={system.logo_url || ''}
            alt={`${name} logo`}
            onError={handleLogoLoadError}
            onClick={handleImageClick}
          />
        </div>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <p className="lab-catalog-card__name" title={name}>{name}</p>
          <p className="lab-catalog-card__meta">{category} · v1.0.0</p>
        </div>
      </div>

      <button
        type="button"
        className="lab-catalog-card__btn"
        onClick={(e) => {
          e.stopPropagation();
          onRequestAccess(id);
        }}
        disabled={isRequesting}
      >
        {isRequesting ? 'Processing...' : 'Request Access'}
      </button>
    </div>
  );
};

export default RequestAccessCard;