/**
 * Input Validation and Sanitization
 * 
 * Utilities for validating and sanitizing user input to prevent
 * injection attacks, XSS, and other security vulnerabilities.
 */

/**
 * Decode common HTML entities. Runs repeatedly so that double-encoded input
 * such as `&amp;lt;script&amp;gt;` cannot survive as markup after one pass.
 */
function decodeHTMLEntities(input: string): string {
  let current = input;
  for (let i = 0; i < 5; i++) {
    const next = current
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#x27;|&#39;/gi, "'")
      .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
      .replace(/&#x([0-9a-f]+);/gi, (_m, code) => String.fromCharCode(parseInt(code, 16)))
      .replace(/&amp;/gi, '&');
    if (next === current) break;
    current = next;
  }
  return current;
}

/**
 * Sanitize untrusted text to prevent XSS attacks.
 *
 * Entities are decoded first and tags are stripped afterwards, so encoded
 * markup cannot come back as live markup. Script-capable URL schemes and
 * inline event handlers are removed, and any remaining angle brackets are
 * escaped. The result is plain text that is safe to place in HTML.
 */
export function sanitizeHTML(input: string): string {
  if (!input) return '';

  let output = stripTags(decodeHTMLEntities(input));
  let previous: string;
  do {
    previous = output;
    output = output
      .replace(/(javascript|vbscript|data)\s*:/gi, '') // Strip script-capable URL schemes
      .replace(/\bon\w+\s*=/gi, ''); // Strip inline event handlers
  } while (output !== previous);

  // Escape every remaining angle bracket so no markup can survive.
  return output.replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Remove markup with a single left-to-right scan. Text inside <script> and
 * <style> elements is dropped along with the tags. An unterminated tag drops
 * the rest of the input.
 */
function stripTags(input: string): string {
  let result = '';
  let skipUntil: string | null = null;
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch !== '<') {
      if (skipUntil === null) result += ch;
      i++;
      continue;
    }
    const end = input.indexOf('>', i + 1);
    if (end === -1) break;
    const tag = input.slice(i + 1, end).trim().toLowerCase();
    const name = tag.replace(/^\//, '').split(/[\s/]/)[0];
    if (skipUntil === null && !tag.startsWith('/') && (name === 'script' || name === 'style')) {
      skipUntil = name;
    } else if (skipUntil !== null && tag.startsWith('/') && name === skipUntil) {
      skipUntil = null;
    }
    i = end + 1;
  }
  return result;
}

/**
 * Remove template expressions (`${...}`, `{{...}}`, `{%...%}`, `<%...%>`)
 * and then apply {@link sanitizeHTML}.
 */
export function preventXSS(input: string): string {
  if (!input) return '';
  const withoutTemplates = input
    .replace(/\$\{[\s\S]*?\}/g, '')
    .replace(/\{\{[\s\S]*?\}\}/g, '')
    .replace(/\{%[\s\S]*?%\}/g, '')
    .replace(/<%[\s\S]*?%>/g, '');
  return sanitizeHTML(withoutTemplates);
}

/**
 * Sanitize string for SQL queries (basic protection, use parameterized queries!)
 */
export function sanitizeSQL(input: string): string {
  if (!input) return '';
  
  // Remove SQL injection patterns
  return input
    .replace(/['";\\]/g, '') // Remove quotes and backslashes
    .replace(/--/g, '') // Remove SQL comments
    .replace(/\/\*/g, '') // Remove block comment starts
    .replace(/\*\//g, '') // Remove block comment ends
    .replace(/#/g, '') // Remove MySQL-style comments
    .trim();
}

/**
 * Alias of {@link sanitizeSQL}. This is defence in depth only: database
 * access must use parameterized queries (Drizzle's query builder or the
 * `sql` template tag), never string concatenation.
 */
export const preventSQLInjection = sanitizeSQL;

/**
 * Sanitize a user-supplied relative file path.
 *
 * Returns an empty string when the path is unsafe: it is absolute (Unix,
 * Windows drive or UNC), contains a `..` segment after URL-decoding, or
 * contains a null byte. Unsafe paths are rejected rather than repaired,
 * because a repaired path can still point somewhere the caller did not mean.
 * Safe paths are returned with forward slashes and no empty segments.
 */
export function sanitizeFilePath(input: string): string {
  if (!input) return '';

  let decoded = input;
  try {
    decoded = decodeURIComponent(input);
  } catch {
    return '';
  }

  if (decoded.includes('\0')) return '';

  const normalized = decoded.trim().replace(/\\/g, '/');
  if (normalized.startsWith('/')) return '';
  if (/^[a-z]:/i.test(normalized)) return '';
  if (normalized.includes('..')) return '';

  return normalized.split('/').filter((segment) => segment && segment !== '.').join('/');
}

/** Alias of {@link sanitizeFilePath}. */
export const preventPathTraversal = sanitizeFilePath;

/**
 * Sanitize email address
 */
export function sanitizeEmail(input: string): string {
  if (!input) return '';
  
  // Remove whitespace and convert to lowercase
  return input.trim().toLowerCase();
}

/**
 * Sanitize URL to prevent javascript: and data: protocols
 */
export function sanitizeURL(input: string): string {
  if (!input) return '';
  
  const trimmed = input.trim();
  
  // Block dangerous protocols
  const dangerousProtocols = ['javascript:', 'data:', 'vbscript:', 'file:'];
  for (const protocol of dangerousProtocols) {
    if (trimmed.toLowerCase().startsWith(protocol)) {
      return '';
    }
  }
  
  return trimmed;
}

/**
 * Sanitize filename to prevent security issues
 */
export function sanitizeFilename(input: string): string {
  if (!input) return '';
  
  // Remove directory separators and special characters
  return input
    .replace(/[\/\\]/g, '') // Remove slashes
    .replace(/[<>:"|?*]/g, '') // Remove Windows invalid chars
    .replace(/\.\./g, '') // Remove parent directory references
    .replace(/^\.+/, '') // Remove leading dots
    .trim()
    .substring(0, 255); // Limit length
}

/**
 * Validate and sanitize integer input
 */
export function sanitizeInteger(input: any, min?: number, max?: number): number | null {
  const num = parseInt(input, 10);
  
  if (isNaN(num)) return null;
  if (min !== undefined && num < min) return null;
  if (max !== undefined && num > max) return null;
  
  return num;
}

/**
 * Validate and sanitize float input
 */
export function sanitizeFloat(input: any, min?: number, max?: number): number | null {
  const num = parseFloat(input);
  
  if (isNaN(num)) return null;
  if (min !== undefined && num < min) return null;
  if (max !== undefined && num > max) return null;
  
  return num;
}

/**
 * Sanitize boolean input
 */
export function sanitizeBoolean(input: any): boolean {
  if (typeof input === 'boolean') return input;
  if (input === 'true' || input === '1' || input === 1) return true;
  if (input === 'false' || input === '0' || input === 0) return false;
  return false;
}

/**
 * Sanitize JSON string
 */
export function sanitizeJSON(input: string): any | null {
  if (!input) return null;
  
  try {
    return JSON.parse(input);
  } catch (error) {
    return null;
  }
}

/**
 * Validate email format
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Validate URL format
 */
export function isValidURL(url: string): boolean {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Validate UUID format
 */
export function isValidUUID(uuid: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(uuid);
}

/**
 * Validate phone number format (basic)
 */
export function isValidPhoneNumber(phone: string): boolean {
  const phoneRegex = /^\+?[\d\s\-()]{10,}$/;
  return phoneRegex.test(phone);
}

/**
 * Sanitize object by removing potentially dangerous properties
 */
export function sanitizeObject<T extends Record<string, any>>(
  obj: T,
  allowedKeys: string[]
): Partial<T> {
  const sanitized: Partial<T> = {};
  
  for (const key of allowedKeys) {
    if (key in obj) {
      sanitized[key as keyof T] = obj[key];
    }
  }
  
  return sanitized;
}

/**
 * Escape special characters for regex
 */
export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Truncate string to maximum length
 */
export function truncateString(input: string, maxLength: number): string {
  if (!input || input.length <= maxLength) return input;
  return input.substring(0, maxLength);
}

/**
 * Remove null bytes from string
 */
export function removeNullBytes(input: string): string {
  return input.replace(/\0/g, '');
}

/**
 * Normalize whitespace in string
 */
export function normalizeWhitespace(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

/**
 * Check if string contains only alphanumeric characters
 */
export function isAlphanumeric(input: string): boolean {
  return /^[a-zA-Z0-9]+$/.test(input);
}

/**
 * Check if string contains only letters
 */
export function isAlpha(input: string): boolean {
  return /^[a-zA-Z]+$/.test(input);
}

/**
 * Check if string contains only numbers
 */
export function isNumeric(input: string): boolean {
  return /^[0-9]+$/.test(input);
}

/**
 * Sanitize search query to prevent injection
 */
export function sanitizeSearchQuery(query: string): string {
  if (!query) return '';
  
  return query
    .trim()
    .replace(/[<>'"`;(){}[\]\\]/g, '') // Remove potentially dangerous characters
    .substring(0, 200); // Limit length
}

/**
 * Validate IP address format
 */
export function isValidIPAddress(ip: string): boolean {
  // IPv4
  const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}$/;
  if (ipv4Regex.test(ip)) {
    const parts = ip.split('.');
    return parts.every(part => {
      const num = parseInt(part, 10);
      return num >= 0 && num <= 255;
    });
  }
  
  // IPv6 (basic check)
  const ipv6Regex = /^([0-9a-f]{0,4}:){7}[0-9a-f]{0,4}$/i;
  return ipv6Regex.test(ip);
}

/**
 * Comprehensive input sanitization for common use cases
 */
export function sanitizeInput(input: any, type: 'string' | 'email' | 'url' | 'int' | 'float' | 'bool' | 'html'): any {
  switch (type) {
    case 'string':
      return typeof input === 'string' ? normalizeWhitespace(removeNullBytes(input)) : '';
    case 'email':
      return sanitizeEmail(input);
    case 'url':
      return sanitizeURL(input);
    case 'int':
      return sanitizeInteger(input);
    case 'float':
      return sanitizeFloat(input);
    case 'bool':
      return sanitizeBoolean(input);
    case 'html':
      return sanitizeHTML(input);
    default:
      return input;
  }
}

/**
 * Rate limit key sanitization
 */
export function sanitizeRateLimitKey(key: string): string {
  return key
    .replace(/[^a-zA-Z0-9:_-]/g, '_')
    .substring(0, 100);
}

/**
 * Sanitize database identifier (table/column name)
 */
export function sanitizeDatabaseIdentifier(identifier: string): string {
  // Only allow alphanumeric and underscores
  return identifier.replace(/[^a-zA-Z0-9_]/g, '').substring(0, 64);
}
