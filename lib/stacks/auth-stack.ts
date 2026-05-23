// infrastructure/lib/stacks/auth-stack.ts
// Architect Agent — Week 1 Deliverable
// Tickets: RAIL-003

import * as cdk from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';

interface AuthStackProps extends cdk.StackProps {
  environment: 'dev' | 'staging' | 'prod';
}

export class AuthStack extends cdk.Stack {
  public readonly userPool: cognito.UserPool;
  public readonly userPoolClient: cognito.UserPoolClient;

  constructor(scope: Construct, id: string, props: AuthStackProps) {
    super(scope, id, props);

    const { environment } = props;
    const isProd = environment === 'prod';

    // ─── Cognito User Pool ───────────────────────────────────────────────────
    this.userPool = new cognito.UserPool(this, 'UserPool', {
      userPoolName: `railbook-${environment}`,

      // Sign-in options
      signInAliases: {
        email: true,       // users sign in with email
        username: false,   // no username — email only
      },
      autoVerify: { email: true },

      // Password policy
      passwordPolicy: {
        minLength: 8,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: false,   // keep it user-friendly
        tempPasswordValidity: cdk.Duration.days(7),
      },

      // MFA — required in prod, optional in dev/staging
      mfa: isProd ? cognito.Mfa.REQUIRED : cognito.Mfa.OPTIONAL,
      mfaSecondFactor: {
        sms: false,   // TOTP only — no SMS cost, no SIM-swap risk
        otp: true,    // Google Authenticator / Authy
      },

      // Account recovery — email only (more secure than phone)
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,

      // Self sign-up enabled
      selfSignUpEnabled: true,

      // Standard attributes — mark email and given_name as required
      standardAttributes: {
        email: { required: true, mutable: true },
        givenName: { required: false, mutable: true },
        familyName: { required: false, mutable: true },
      },

      // Email verification message
      userVerification: {
        emailSubject: 'Verify your RailBook account',
        emailBody: 'Your verification code is {####}. This code expires in 24 hours.',
        emailStyle: cognito.VerificationEmailStyle.CODE,
      },

      // Deletion protection in prod
      deletionProtection: isProd,

      // Advanced security (anomaly detection) — prod only to save cost
      advancedSecurityMode: isProd
        ? cognito.AdvancedSecurityMode.ENFORCED
        : cognito.AdvancedSecurityMode.OFF,
    });

    // ─── App Client ──────────────────────────────────────────────────────────
    // SPA client — no client secret (public client for browser)
    this.userPoolClient = this.userPool.addClient('WebClient', {
      userPoolClientName: `railbook-${environment}-web`,

      // Auth flows — use SRP (Secure Remote Password) — never plain password
      authFlows: {
        userSrp: true,                  // standard SRP flow
        userPassword: false,            // NEVER allow plain password auth
        custom: false,
        adminUserPassword: false,
      },

      // Token validity
      accessTokenValidity: cdk.Duration.hours(1),
      idTokenValidity: cdk.Duration.hours(1),
      refreshTokenValidity: cdk.Duration.days(30),

      // Prevent user existence errors leaking (security hardening)
      preventUserExistenceErrors: true,

      // OAuth / hosted UI not needed (custom auth UI)
      generateSecret: false,
    });

    // ─── SSM Outputs ─────────────────────────────────────────────────────────
    new ssm.StringParameter(this, 'UserPoolId', {
      parameterName: `/railbook/${environment}/cognito/userPoolId`,
      stringValue: this.userPool.userPoolId,
    });

    new ssm.StringParameter(this, 'UserPoolArn', {
      parameterName: `/railbook/${environment}/cognito/userPoolArn`,
      stringValue: this.userPool.userPoolArn,
    });

    new ssm.StringParameter(this, 'ClientId', {
      parameterName: `/railbook/${environment}/cognito/clientId`,
      stringValue: this.userPoolClient.userPoolClientId,
    });

    // JWKS URL — used by Lambda JWT middleware to verify tokens
    new ssm.StringParameter(this, 'JwksUrl', {
      parameterName: `/railbook/${environment}/cognito/jwksUrl`,
      stringValue: `https://cognito-idp.${this.region}.amazonaws.com/${this.userPool.userPoolId}/.well-known/jwks.json`,
    });

    // ─── Stack Outputs ───────────────────────────────────────────────────────
    new cdk.CfnOutput(this, 'UserPoolIdOutput', {
      value: this.userPool.userPoolId,
      exportName: `RailBook-${environment}-UserPoolId`,
    });
    new cdk.CfnOutput(this, 'UserPoolClientIdOutput', {
      value: this.userPoolClient.userPoolClientId,
      exportName: `RailBook-${environment}-UserPoolClientId`,
    });
  }
}
