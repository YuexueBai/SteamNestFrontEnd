import { describe, expect, it } from 'vitest'

import {
  fieldsFrom422,
  resolveFocusKey,
  validateEmail,
  validatePassword,
  validateUsername,
  validateVerificationCode,
  type AuthFieldName,
} from './loginCardHelpers'

describe('login field validation', () => {
  it('accepts boundary-valid credentials and rejects malformed values', () => {
    expect(validateUsername('valid_name')).toBeNull()
    expect(validateUsername('ab')).toBeTruthy()
    expect(validatePassword('long-enough')).toBeNull()
    expect(validatePassword('short')).toBeTruthy()
    expect(validateEmail('User@Example.com')).toBeNull()
    expect(validateEmail('bad')).toBeTruthy()
    expect(validateVerificationCode('123456', 6)).toBeNull()
    expect(validateVerificationCode('12345', 6)).toBeTruthy()
  })

  it('maps 422 fields and chooses the matching focus target per tab/step', () => {
    expect(fieldsFrom422({
      detail: [
        { loc: ['body', 'username'] },
        { loc: ['body', 'verification_code'] },
        { loc: ['body', 'unrelated'] },
      ],
    })).toEqual(['username', 'verificationCode'])

    const cases: Array<[Parameters<typeof resolveFocusKey>[0], Parameters<typeof resolveFocusKey>[1], AuthFieldName, AuthFieldName | null]> = [
      ['login', 'credentials', 'email', null],
      ['login', 'credentials', 'password', 'password'],
      ['register', 'credentials', 'verificationCode', 'confirm'],
      ['register', 'email', 'username', 'email'],
      ['register', 'email', 'verificationCode', 'verificationCode'],
    ]
    for (const [tab, step, field, expected] of cases) {
      expect(resolveFocusKey(tab, step, field)).toBe(expected)
    }
  })
})
