# Quillfield Analytics — Information Security Policy

Quillfield Analytics is a fictional company. This policy was written as sample data for the Marginalia demo and describes no real organisation.

Version 3.2 · Owner: Head of Security · Last reviewed: 1 September 2026

## 1. Purpose and scope

This policy describes how Quillfield Analytics protects the data its customers entrust to it. Quillfield provides a hosted analytics platform for retail companies. The policy applies to all employees, contractors and systems that store or process customer data.

## 2. Governance

The Head of Security owns this policy and reviews it at least once a year, or sooner after a significant change to the business or the threat landscape. Exceptions must be approved in writing by the Head of Security and expire after six months.

Our security programme is aligned with the ISO/IEC 27001 control set. Quillfield completed a SOC 2 Type II audit covering the Security and Availability trust services criteria for the period January to June 2026. The SOC 2 report is available to customers and prospective customers under a non-disclosure agreement.

## 3. Access control

All staff sign in to internal systems through single sign-on. Multi-factor authentication is mandatory for every employee and contractor account, and administrators must use hardware security keys.

Access follows the principle of least privilege. Production access is granted per role, approved by the system owner, and expires after 90 days unless it is renewed. User access rights are reviewed every quarter by each system owner. When someone leaves, their access is revoked within 24 hours of their last working day.

Customer users can turn on multi-factor authentication for their own accounts, and a customer administrator can make it mandatory for everyone in their organisation. SAML single sign-on is available on the Enterprise plan.

## 4. Encryption

Data in transit is encrypted with TLS 1.2 or higher on every external connection, and HTTP Strict Transport Security is enabled on all public domains. Older protocols such as TLS 1.0 and 1.1 are disabled.

Customer data at rest is encrypted with AES-256, including databases, backups and object storage. Encryption keys are managed in a cloud key management service and rotated every 12 months. Company laptops use full-disk encryption, and customer data is never stored on them.

## 5. Data location and retention

Customer data is hosted on Amazon Web Services in the eu-west-1 region (Ireland), with encrypted backups in eu-central-1 (Frankfurt). Customer data does not leave the European Union.

Customer data is kept for the duration of the contract. After a contract ends, customer data is deleted within 30 days, and backups containing it expire within a further 35 days. Customers can export all of their data in CSV format at any time before deletion.

## 6. Logging and monitoring

Security logs from production systems are collected in a central logging service and retained for 12 months. Alerts are monitored around the clock by an on-call engineer.

Administrative actions in the Quillfield application are recorded in an audit log that customer administrators can view. Audit log entries are retained for one year.

## 7. Vulnerability management

Third-party dependencies are scanned on every build. Critical vulnerabilities are patched within 7 days of discovery, high-severity vulnerabilities within 30 days, and medium-severity vulnerabilities within 90 days.

An independent firm performs a penetration test at least once a year and after any major change to the platform. A summary letter from the most recent penetration test is available to customers on request.

Security researchers can report vulnerabilities to security@quillfield.example. We acknowledge reports within two business days.

## 8. Incident response

Quillfield maintains a documented incident response plan, which is tested twice a year with tabletop exercises.

If a security incident affects customer data, affected customers are notified without undue delay and in any case within 48 hours of the incident being confirmed. A written post-incident report is shared with affected customers within 10 business days.

## 9. Business continuity and backups

Production databases are backed up continuously with point-in-time recovery, and daily snapshots are kept for 35 days. Our recovery point objective (RPO) is 1 hour and our recovery time objective (RTO) is 4 hours. Restores from backup are tested every quarter, and the disaster recovery plan is exercised once a year.

## 10. People

Background checks are performed on all employees before they start, where local law permits. All staff and contractors sign confidentiality agreements.

Every employee completes security awareness training during onboarding and again every year. Phishing simulations are run every quarter.

## 11. Vendors and subprocessors

Vendors that handle customer data are assessed before they are onboarded and reviewed every year. The current list of subprocessors is published at quillfield.example/subprocessors. Customers are notified at least 30 days before a new subprocessor is added, and can object during that period.

## 12. Secure development

Every code change is reviewed by a second engineer before it is merged, and the main branch is protected. Continuous integration runs automated tests and static analysis on each change.

Production secrets are kept in a secrets manager and never stored in source code. Production and staging environments are separate, and production customer data is never used for testing.

## 13. Contact

Questions about this policy can be sent to security@quillfield.example.
