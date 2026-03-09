// src/modules/organizations/orgs.types.ts

export interface CreateOrganizationRequest {
  name: string;
}

export interface OrganizationResponse {
  id: string;
  name: string;
  createdAt: Date;
}

export interface OrganizationListResponse {
  organizations: OrganizationResponse[];
}
