import * as React from 'react';
import { Html, Head, Body, Container, Hr, Heading, Text } from '@react-email/components';

export function EmailLayout({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Html>
      <Head />
      <Body style={{ background: '#f6f6f6', fontFamily: 'Arial, sans-serif' }}>
        <Container style={{ maxWidth: '560px', margin: '0 auto', background: '#fff', padding: '24px', borderRadius: '12px' }}>
          <Heading>{title}</Heading>
          {children}
          <Hr />
          <Text style={{ fontSize: '12px', color: '#777' }}>AuthX • Secure authentication infrastructure</Text>
        </Container>
      </Body>
    </Html>
  );
}