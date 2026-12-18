import * as React from 'react';
import { Text, Heading } from '@react-email/components';
import { EmailLayout } from './EmailLayout.js';

export const OtpEmail = ({ otp }: { otp: string }) => (
  <EmailLayout title="Your Verification Code">
    <Text>Use the code below:</Text>
    <Heading>{otp}</Heading>
    <Text>This code expires in 10 minutes.</Text>
  </EmailLayout>
);
