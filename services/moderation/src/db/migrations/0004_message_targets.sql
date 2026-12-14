ALTER TABLE cases DROP CONSTRAINT cases_target_type_check;
ALTER TABLE cases ADD CHECK (target_type IN ('post', 'comment', 'teacher_review', 'message'));
