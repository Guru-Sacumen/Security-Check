import React from 'react';
import IntegrationLibrary from "./IntegrationLibrary";
import AuthGuard from "../../components/AuthGuard/AuthGuard";

const IntegrationRoutes = [
  {
    path: "integration-library",
    element: (
      <AuthGuard>
        <IntegrationLibrary />
      </AuthGuard>
    )
  }
];

export default IntegrationRoutes;

