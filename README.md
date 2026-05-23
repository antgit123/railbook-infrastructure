# railbook-infrastructure

AWS CDK infrastructure for the RailBook platform — [Architect Agent v1.0]

## What's in here

```
bin/
  railbook.ts          # CDK app entry — instantiates all stacks across 3 environments
lib/
  stacks/
    network-stack.ts   # VPC (3-tier), Security Groups, VPC Flow Logs, SSM outputs
    auth-stack.ts      # Cognito User Pool (TOTP MFA, SRP, email verification)
    pipeline-stack.ts  # CodePipeline: Source → Build → Dev → Staging → Prod (manual gate)
test/                  # CDK snapshot tests (add as stacks grow)
```

## Environments

| Environment | Purpose | Branch |
|---|---|---|
| `dev` | Feature development | `dev/**` |
| `staging` | Integration testing & UAT | `staging` |
| `prod` | Live traffic | `main` (manual approval) |

## Quick start

```bash
npm install
npm run build

# First time — bootstrap CDK in each account
cdk bootstrap aws://ACCOUNT_ID/ap-southeast-2

# Deploy dev environment
npm run deploy:dev

# Synth only (no deploy)
npm run synth
```

## SSM Parameters produced

After deploy, all downstream services read config from SSM:

| Parameter | Content |
|---|---|
| `/railbook/{env}/network/vpcId` | VPC ID |
| `/railbook/{env}/network/lambdaSGId` | Lambda Security Group ID |
| `/railbook/{env}/cognito/userPoolId` | Cognito User Pool ID |
| `/railbook/{env}/cognito/clientId` | Cognito App Client ID |
| `/railbook/{env}/cognito/jwksUrl` | JWKS endpoint for JWT verification |

## Before you deploy

1. Replace `REPLACE_*_ACCOUNT_ID` in `cdk.json` with your actual AWS account IDs
2. Replace `your-org` and `REPLACE_ME` in `pipeline-stack.ts` with your GitHub org and CodeStar connection ARN
3. Run `cdk bootstrap` in each target account
