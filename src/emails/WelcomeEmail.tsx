import * as React from 'react';
import { Text } from '@react-email/components';
import  {EmailLayout}  from './EmailLayout.js';

export const WelcomeEmail = ({ name = 'there' }: { name?: string }) => (
  <EmailLayout title="Welcome to AuthX 🚀">
    <Text>Hi {name},</Text>
    <Text>Your account has been created successfully.</Text>
    <Text>We’re excited to have you onboard.</Text>
  </EmailLayout>
);