import { describe, it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../src/app.js'

const app = createApp()

describe('Auth basic flow', () => {
  it('rejects unauthenticated request', async () => {
    const res = await request(app).get('/v1/users/me')
    expect(res.status).toBe(401)
  })
})