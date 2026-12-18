import * as React from 'react';
import { Text, Section, Button } from '@react-email/components';
import { EmailLayout } from './EmailLayout.js';

export const InviteEmail = ({ inviterName, orgName, inviteLink }: { inviterName: string; orgName: string; inviteLink: string }) => (
  <EmailLayout title="You're Invited 🎉">
    <Text><b>{inviterName}</b> invited you to join <b>{orgName}</b>.</Text>
    <Section>
      <Button href={inviteLink}>Accept Invitation</Button>
    </Section>
  </EmailLayout>
);