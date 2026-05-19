# Simple PR Validation Setup Guide

This guide shows you how to set up PR validation to check security, dead code, and quality when you raise a pull request. **No AWS or cloud infrastructure required.**

## What This Does

When you create a pull request, GitHub Actions will automatically run:
- **Security checks**: Semgrep (SAST), pip-audit (dependencies), Gitleaks (secrets)
- **Tests**: Unit tests with coverage (must be ≥80%)
- **Quality checks**: Dead code detection (vulture), Linting (ruff, mypy)
- **Gate job**: Ensures ALL checks pass before merge is allowed

## Quick Setup (3 Steps)

### Step 1: Install Pre-Commit Hooks (Optional but Recommended)

Pre-commit hooks catch issues locally before you push.

```bash
# Install pre-commit
pip install pre-commit==3.7.1

# Install hooks from .pre-commit-config.yaml
pre-commit install

# Run hooks manually
pre-commit run --all-files
```

### Step 2: Configure GitHub Branch Protection

1. Go to your repository on GitHub
2. Click **Settings** → **Branches**
3. Click **Add branch protection rule**
4. **Branch name pattern**: Enter `main`
5. ✅ **Require status checks to pass before merging**
6. ✅ **Require branches to be up to date before merging**
7. In status checks, search for and check: `Pipeline / Gate`
8. ✅ **Require pull request reviews before merging**
9. **Required number of approving reviews**: Set to `1`
10. ✅ **Dismiss stale PR approvals when new commits are pushed**
11. ✅ **Do not allow bypassing the above settings**
12. ✅ **Restrict who can push to matching branches** → Only users with admin access
13. ❌ **Allow force pushes** (leave unchecked)
14. ❌ **Allow deletions** (leave unchecked)
15. Click **Create**

### Step 3: Test It

```bash
# Create a test branch
git checkout -b test/pr-validation

# Make a small change
echo "test" >> README.md

# Commit and push
git add README.md
git commit -m "test: PR validation"
git push origin test/pr-validation

# Create a pull request on GitHub targeting main
```

Go to the **Actions** tab in GitHub to watch all the checks running in parallel.

## How It Works

### Parallel Jobs (All run at the same time)

| Job | What It Checks | Fails If |
|-----|----------------|----------|
| Security / SAST | Code security issues (Semgrep) | Security vulnerabilities found |
| Security / Dependencies | Dependency vulnerabilities (pip-audit, OSV) | CVEs found in dependencies |
| Security / Secrets | Leaked secrets (Gitleaks) | API keys, passwords, tokens found |
| Tests / Unit | Unit tests + coverage | Coverage < 80% or tests fail |
| Quality / Dead Code | Unused code (vulture, deptry) | Dead code or missing dependencies |
| Quality / Lint | Code style and types (ruff, mypy) | Linting errors or type errors |

### Gate Job

The `Pipeline / Gate` job runs last and checks that ALL 6 jobs passed. If any job fails, the gate fails and you cannot merge.

## Daily Usage

```bash
# 1. Create feature branch
git checkout -b feature/my-change

# 2. Make changes
# ... edit files ...

# 3. Pre-commit hooks run automatically (if installed)
git add .
git commit -m "feat: add my feature"

# 4. Push to GitHub
git push origin feature/my-change

# 5. Create PR on GitHub
# All checks run automatically

# 6. Wait for all checks to pass
# Request code review

# 7. Merge when approved and all checks pass
```

## Troubleshooting

### Pre-commit hooks fail
```bash
# Run hooks manually to see details
pre-commit run --all-files --verbose

# Skip hooks temporarily (not recommended)
git commit --no-verify -m "message"
```

### Coverage < 80%
```bash
# Run coverage locally
pytest --cov=. --cov-report=term-missing

# Add more tests to increase coverage
```

### Security scan finds issues
- Fix the security issues
- Update vulnerable dependencies
- Remove any leaked secrets

### Linting fails
```bash
# Run linters locally
ruff check .
mypy . --strict --ignore-missing-imports

# Auto-fix some issues
ruff check --fix .
```

## View Results

All results are available in GitHub:

- **Security tab**: Semgrep results, dependency vulnerabilities
- **Actions tab**: Workflow run logs and artifacts
- **PR checks panel**: Real-time status of each job

## Files Created

- `.pre-commit-config.yaml` - Local pre-commit hooks
- `.github/workflows/pr-validation.yml` - PR validation workflow (no AWS required)
- `docs/github-branch-protection-config.md` - Detailed branch protection steps
- `docs/pr-outcome-examples.md` - Example PR outcomes

## No Secrets Required

This setup uses GitHub's built-in authentication. No external secrets or API keys needed.

## Next Steps

After this is working:
1. Add Codecov for coverage reporting (optional)
2. Set up Dependabot for automated dependency updates
3. Add more tests to increase coverage
4. Customize the checks based on your project needs

## Support

If a job fails:
1. Click on the failed job in the Actions tab
2. Read the error message
3. Fix the issue locally
4. Commit and push the fix
5. The checks will re-run automatically
