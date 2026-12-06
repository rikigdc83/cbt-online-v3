import test from 'node:test';
import assert from 'node:assert/strict';
import { maskSecretKey, validateBucketName, validateSupabaseUrl } from './supabase-validator';

test('validateSupabaseUrl accepts valid HTTPS Supabase project URLs', () => {
  const res = validateSupabaseUrl('https://abcdefghijklmno.supabase.co/rest/v1');
  assert.equal(res.valid, true);
  assert.equal(res.normalizedUrl, 'https://abcdefghijklmno.supabase.co');
});

test('validateSupabaseUrl blocks HTTP, localhost, metadata IP, and private networks', () => {
  assert.equal(validateSupabaseUrl('http://abcdefghijklmno.supabase.co').valid, false);
  assert.equal(validateSupabaseUrl('https://localhost:54321').valid, false);
  assert.equal(validateSupabaseUrl('https://127.0.0.1').valid, false);
  assert.equal(validateSupabaseUrl('https://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validateSupabaseUrl('https://192.168.1.10').valid, false);
  assert.equal(validateSupabaseUrl('https://10.0.0.5').valid, false);
  assert.equal(validateSupabaseUrl('https://user:pass@abc.supabase.co').valid, false);
});

test('validateBucketName and maskSecretKey work as expected', () => {
  assert.equal(validateBucketName('cbt-assets'), true);
  assert.equal(validateBucketName('CBT Assets!'), false);
  assert.equal(maskSecretKey(''), '');
  assert.equal(maskSecretKey('short'), '••••••••');
  assert.equal(maskSecretKey('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9_1234'), 'eyJhbG••••••••1234');
});
