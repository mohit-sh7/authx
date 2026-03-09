import { describe, it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app.js'

const app = createApp()

describe('API Keys', () => {
  it('cannot create api key without auth', async () => {
    const res = await request(app).post('/v1/api-keys/org123')
    expect(res.status).toBe(401)
  })
})