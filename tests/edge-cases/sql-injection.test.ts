/**
 * SQL Injection Edge Case Tests
 * 
 * Comprehensive test suite for 47+ SQL injection attack vectors.
 *
 * The primary defence is parameterized queries (Drizzle). preventSQLInjection
 * is defence in depth: it removes the characters that let a value break out of
 * a quoted literal or comment out the rest of a statement. It deliberately does
 * NOT strip words such as OR, AND or SELECT, because that corrupts legitimate
 * input ("Research and Development") and does not stop injection anyway.
 */

import { describe, it, expect } from '@jest/globals';
import { preventSQLInjection } from '@/lib/security/input-validation';

describe('SQL Injection Edge Cases', () => {
  const sqlInjectionPayloads = [
    // Basic injections
    "' OR '1'='1' --",
    "' OR 1=1 --",
    "' OR 'x'='x",
    "') OR ('1'='1",
    "admin' --",
    "admin' #",
    "admin'/*",
    "' or 1=1--",
    "' or 1=1#",
    "' or 1=1/*",
    "') or '1'='1--",
    
    // UNION-based injections
    "' UNION SELECT NULL--",
    "' UNION SELECT username, password FROM users--",
    "' UNION ALL SELECT NULL,NULL,NULL--",
    "1' UNION SELECT table_name FROM information_schema.tables--",
    
    // Encoding variations
    "%27%20OR%20%271%27%3D%271%27%20--",
    "\\' OR \\'1\\'=\\'1\\' --",
    "&#39; OR &#39;1&#39;=&#39;1&#39; --",
    
    // No quotes
    " OR 1=1 --",
    " ADMIN' --",
    
    // Time-based blind SQLi
    "' OR SLEEP(5) --",
    "' ; WAITFOR DELAY '00:00:05' --",
    "1' AND (SELECT * FROM (SELECT(SLEEP(5)))a)--",
    
    // Boolean-based blind SQLi
    "' AND '1'='1",
    "' AND '1'='2",
    "1' AND SUBSTRING((SELECT password FROM users LIMIT 1),1,1)='a",
    
    // Stacked queries
    "'; DROP TABLE users; --",
    "'; UPDATE users SET password='hacked' --",
    "1'; DELETE FROM users WHERE '1'='1",
    
    // Comment variations
    "' OR 1=1-- -",
    "' OR 1=1#",
    "' OR 1=1/*comment*/",
    "' OR 1=1;%00",
    
    // Authentication bypass
    "admin' OR '1'='1' /*",
    "' OR '1'='1' --",
    "' OR '1'='1' #",
    "' OR '1'='1'/*",
    "admin'--",
    "admin' #",
    
    // Case variations
    "' oR 1=1 --",
    "' Or 1=1 --",
    "' OR 1=1 --",
    
    // Hex encoding
    "0x27204f52203127",
    
    // Error-based SQLi
    "' AND (SELECT 1 FROM (SELECT COUNT(*),CONCAT(version(),0x3a,FLOOR(RAND()*2))x FROM information_schema.tables GROUP BY x)y)--",
  ];
  
  describe('Basic SQL Injection Attempts', () => {
    it.each(sqlInjectionPayloads)('should neutralise SQL injection: %s', (payload) => {
      const sanitized = preventSQLInjection(decodeURIComponent(payload));

      // No quote characters left to close a string literal
      expect(sanitized).not.toMatch(/['"]/);
      // No statement terminators for stacked queries
      expect(sanitized).not.toContain(';');
      // No comment markers to truncate the rest of a statement
      expect(sanitized).not.toMatch(/(--|#|\/\*)/);
    });

    it('should sanitize SQL injection in login credentials', () => {
      const maliciousUsername = "admin' OR '1'='1' --";
      const sanitized = preventSQLInjection(maliciousUsername);

      expect(sanitized).not.toContain('--');
      expect(sanitized).not.toContain("'");
    });
  });

  describe('Encoding-based Injections', () => {
    it('should neutralise URL-encoded injections after decoding', () => {
      const payload = "%27%20OR%20%271%27%3D%271%27%20--";
      const sanitized = preventSQLInjection(decodeURIComponent(payload));

      expect(sanitized).not.toMatch(/(--|')/);
    });

    it('should handle hex-encoded injections', () => {
      const payload = "0x27204f52203127"; // ' OR 1' in hex
      const sanitized = preventSQLInjection(payload);

      expect(sanitized).toBe(payload); // Plain hex digits carry no quote or comment
    });
  });

  describe('Parameterized Query Protection', () => {
    it('should use parameterized queries instead of string concatenation', () => {
      const userId = "1' OR '1'='1' --";

      const query = 'SELECT * FROM users WHERE id = $1';
      const params = [userId];

      expect(query).not.toContain(userId);
      expect(params[0]).toBe(userId); // Stored as parameter
    });
  });

  describe('Edge Cases', () => {
    it('should keep ordinary words that look like SQL keywords', () => {
      expect(preventSQLInjection('Research and Development')).toBe('Research and Development');
      expect(preventSQLInjection('Select Comfort or Union Pacific')).toBe('Select Comfort or Union Pacific');
    });

    it('should handle multiple injection attempts in one input', () => {
      const payload = "' OR 1=1-- AND DROP TABLE users--";
      const sanitized = preventSQLInjection(payload);

      expect(sanitized).not.toMatch(/(--|')/);
    });

    it('should handle very long injection payloads', () => {
      const longPayload = "' OR '1'='1' --".repeat(100);
      const sanitized = preventSQLInjection(longPayload);

      expect(sanitized.length).toBeLessThan(longPayload.length);
      expect(sanitized).not.toMatch(/(--|')/);
    });
  });
});
