-- The merge/pull request opened for a workspace's branch, so you do not have to dig it out of the chat.
-- Set automatically when an agent creates one, or by hand.
ALTER TABLE workspaces ADD COLUMN mr_url TEXT;
