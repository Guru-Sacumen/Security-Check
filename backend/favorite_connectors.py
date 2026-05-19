"""
Favorite Connectors Configuration

This file defines the list of favorite connectors that should be displayed first
in the Pre-Built Connectors section, before the remaining connectors in alphabetical order.

The connectors are categorized for easier management and are displayed in the order
they appear in this list within their category.
"""

# Top 100 Favorite Connectors - Ordered by priority
FAVORITE_CONNECTORS = [
    # Cloud Platforms
    "Amazon Web Services (AWS)",
    "Amazon S3",
    "Amazon EC2",
    "Amazon RDS",
    "Microsoft Azure",
    "Azure Active Directory",
    "Google Cloud",
    "Google Cloud Storage",
    "Oracle Cloud (OCI)",
    "IBM Cloud",
    
    # Identity & Access Management
    "Okta",
    "Auth0",
    "Ping Identity",
    "OneLogin",
    "Jumpcloud",
    "CyberArk",
    "DUO Security MFA",
    
    # Security - EDR/XDR
    "CrowdStrike Falcon XDR",
    "CrowdStrike Falcon Cloud Security",
    "SentinelOne Singularity XDR",
    "Microsoft Defender for Endpoint",
    "Microsoft Defender for Cloud",
    "Palo Alto Cortex XDR",
    "Trend VisionOne",
    "Sophos XDR",
    "Trellix XDR",
    "Cybereason EDR",
    
    # Security - SIEM/SOAR
    "Splunk Enterprise Security",
    "Splunk SOAR",
    "IBM QRadar SIEM",
    "IBM QRadar SOAR",
    "MS Azure Sentinel",
    "Exabeam SOAR",
    "Sumo Logic Cloud SIEM",
    "LogRhythm SIEM",
    "Securonix",
    "ServiceNow SOAR",
    
    # Security - Network/Firewall
    "Palo Alto Networks NGFW",
    "Cisco Secure Firewall",
    "FortiGate",
    "Check Point Network Security",
    "Cloudflare WAF",
    "Zscaler ZTNA",
    "SonicWall NSa Series",
    "WatchGuard Firebox",
    "Juniper SRX Series Firewalls",
    "F5 BIG-IP",
    
    # Security - DLP
    "Proofpoint DLP",
    "Symantec DLP",
    "Digital Guardian DLP",
    "Forcepoint DLP",
    "CheckPoint DLP",
    "Varonis Data Security",
    "Netskope One DLP",
    "McAfee DLP",
    
    # DevOps & CI/CD
    "GitHub DevOps",
    "GitLab DevOps Platform",
    "Jenkins",
    "CircleCI",
    "Buildkite",
    "Bitbucket",
    "TeamCity",
    "Travis CI",
    "GitGuardian",
    "SonarQube",
    
    # Monitoring & Observability
    "Datadog Modern Infrastructure Monitoring",
    "New Relic",
    "Dynatrace Cloud monitoring",
    "Splunk Enterprise Log Management",
    "Prometheus",
    "Grafana",
    "Elastic Search",
    "Sumo Logic Monitoring and Troubleshooting",
    "AppDynamics",
    "LogicMonitor Cloud",
    
    # Collaboration & Communication
    "Microsoft Teams",
    "Slack",
    "Zoom",
    "Google Workspace",
    "Webex App",
    "Discord",
    "Mattermost",
    "Rocket.Chat",
    "Atlassian Confluence",
    "Figma",
    
    # Project Management
    "Atlassian Jira",
    "Jira Service Management",
    "Asana",
    "Trello",
    "Monday.com",
    "ClickUp",
    "Notion Knowledge Management & Productivity",
    "Linear",
    "Smartsheet",
    "Basecamp",
    
    # CRM & Sales
    "Salesforce",
    "Salesforce CRM",
    "HubSpot CMS",
    "Hubspot Service Hub",
    "Pipedrive CRM",
    "Zendesk",
    "Freshdesk",
    "Intercom",
    "Zoho CRM",
    "Microsoft Dynamics 365",
    
    # Data & Analytics
    "Snowflake Data Warehouse",
    "Databricks Data Lakehouse",
    "BigQuery",
    "Amazon Redshift",
    "MongoDB",
    "PostgreSQL",
    "Redis",
    "Elastic SIEM",
    "Tableau",
    "Power BI",
    
    # Popular SaaS
    "Stripe",
    "Shopify",
    "Mailchimp",
    "Twilio (SMS/Voice)",
    "SendGrid",
    "Dropbox",
    "Box",
    "Google Drive",
    "OneDrive",
    "Sharepoint",
    
    # ITSM & Service Management
    "ServiceNow",
    "ServiceNow SIR",
    "BMC Helix ITSM",
    "ManageEngine ServiceDesk Plus",
    "Freshservice",
    "Jitbit Helpdesk",
    "HappyFox",
    "Zendesk Chat",
    "SolarWinds Service Desk",
    "SysAid",
]

# Helper function to check if a connector is a favorite
def is_favorite_connector(connector_name: str) -> bool:
    """Check if a connector is in the favorite list."""
    return connector_name in FAVORITE_CONNECTORS

# Helper function to get the priority order of a favorite connector
def get_connector_priority(connector_name: str) -> int:
    """
    Get the priority order of a connector.
    Returns the index in the favorite list, or a large number if not a favorite.
    """
    try:
        return FAVORITE_CONNECTORS.index(connector_name)
    except ValueError:
        return len(FAVORITE_CONNECTORS)  # Non-favorites go after all favorites
