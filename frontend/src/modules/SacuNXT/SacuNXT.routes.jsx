import React from 'react';
import AuthGuard from '../../components/AuthGuard/AuthGuard';
import SacuNXT from './SacuNXT';

const SacuNXTRoutes = [
  {
    path: 'sacunxt',
    element: (
      <AuthGuard>
        <SacuNXT />
      </AuthGuard>
    ),
  },
  {
    path: 'sacunxt/connectors',
    element: (
      <AuthGuard>
        <SacuNXT />
      </AuthGuard>
    ),
  },
  {
    path: 'sacunxt/connectors/:connectorId',
    element: (
      <AuthGuard>
        <SacuNXT />
      </AuthGuard>
    ),
  },
  {
    path: 'sacunxt/integrations/:integrationId',
    element: (
      <AuthGuard>
        <SacuNXT />
      </AuthGuard>
    ),
  },
];

export default SacuNXTRoutes;
