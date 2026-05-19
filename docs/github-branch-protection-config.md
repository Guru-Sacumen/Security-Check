# GitHub Branch Protection Configuration (Simple Setup)

This document provides the exact UI steps to configure branch protection for the `main` branch in GitHub.

## Prerequisites
- Repository admin access
- GitHub repository with the `.github/workflows/pr-validation.yml` workflow

## Configuration Steps

### Step 1: Navigate to Branch Protection Settings

1. Go to your repository on GitHub
2. Click on **Settings** tab (top navigation)
3. In the left sidebar, click on **Branches** under "Code and automation"
4. Click on **Add branch protection rule** button

### Step 2: Configure Basic Branch Protection

1. **Branch name pattern**: Enter `main` (exact match)
2. **Require status checks to pass before merging**: ✅ Check this box
3. **Require branches to be up to date before merging**: ✅ Check this box

### Step 3: Configure Required Status Checks

1. In the "Status checks found in the last week for this repository" section, search for: `Pipeline / Gate`
2. ✅ Check the box next to `Pipeline / Gate`
3. **Important**: Do NOT check any other status checks
   - Only `Pipeline / Gate` should be required
   - All other checks (Security / SAST, Tests / Unit, etc.) are dependencies of the gate job
   - The gate job aggregates all results and fails if any job is non-success

### Step 4: Configure Pull Request Requirements

1. **Require pull request reviews before merging**: ✅ Check this box
2. **Required number of approving reviews**: Set to `1`
3. **Dismiss stale PR approvals when new commits are pushed**: ✅ Check this box
4. **Require review from CODEOWNERS**: ❌ Leave unchecked (optional, if you have CODEOWNERS file)

### Step 5: Configure Additional Protections

1. **Do not allow bypassing the above settings**: ✅ Check this box
   - This ensures admins cannot bypass branch protection rules
2. **Require branches to be up to date before merging**: ✅ Check this box
   - This ensures the PR is based on the latest main branch
3. **Require linear history**: ✅ Check this box (optional but recommended)
   - Prevents merge commits, requires rebase or squash merge

### Step 6: Configure Branch Deletion and Force Push

1. **Restrict who can push to matching branches**: ✅ Check this box
   - Select "Only users who have admin access"
2. **Allow force pushes**: ❌ Leave unchecked
   - This prevents force pushes to main branch
3. **Allow deletions**: ❌ Leave unchecked
   - This prevents deletion of main branch

### Step 7: Save the Rule

1. Click on **Create** or **Save changes** button at the bottom
2. Verify the rule appears in the branch protection rules list

## Summary of Configuration

| Setting | Value | Reason |
|---------|-------|--------|
| Branch name | `main` | Protect production branch |
| Required status check | `Pipeline / Gate` | Single gate job aggregates all checks |
| Require up-to-date branch | ✅ | Ensures PR is based on latest main |
| Require PR reviews | ✅ | Enforces code review process |
| Required reviews | 1 | Minimum one approval required |
| Dismiss stale approvals | ✅ | Forces re-review after new commits |
| Allow bypass | ❌ | Prevents admin bypass |
| Allow force push | ❌ | Prevents history rewrites |
| Allow deletions | ❌ | Prevents branch deletion |

## Verification

To verify the configuration:

1. Create a new branch from main
2. Make a simple change (e.g., update README.md)
3. Create a pull request targeting main
4. Verify that:
   - The PR shows `Pipeline / Gate` as a required check
   - You cannot merge until `Pipeline / Gate` passes
   - You need at least one approval to merge
   - The branch must be up-to-date with main

## Troubleshooting

### Issue: `Pipeline / Gate` not appearing in status checks
**Solution**: Ensure the `.github/workflows/pr-validation.yml` workflow has run at least once on a PR to main branch.

### Issue: Can still merge without approval
**Solution**: Verify that "Do not allow bypassing the above settings" is checked and that you're not an admin with bypass permissions.

### Issue: PR shows multiple required checks
**Solution**: Uncheck all status checks except `Pipeline / Gate`. The gate job ensures all other checks pass.
