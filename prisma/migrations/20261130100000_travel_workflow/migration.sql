-- CreateTable
CREATE TABLE `applications` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `application_no` VARCHAR(30) NOT NULL,
    `type` VARCHAR(20) NOT NULL,
    `title` VARCHAR(100) NOT NULL,
    `applicant_id` BIGINT NOT NULL,
    `department_id` BIGINT NOT NULL,
    `status` ENUM('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN') NOT NULL DEFAULT 'DRAFT',
    `total_amount_cents` BIGINT NOT NULL,
    `current_node_seq` INTEGER NULL,
    `snapshot` JSON NULL,
    `parent_id` BIGINT NULL,
    `version_no` INTEGER NOT NULL DEFAULT 1,
    `revision` INTEGER NOT NULL DEFAULT 0,
    `submitted_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `applications_application_no_key`(`application_no`),
    UNIQUE INDEX `applications_parent_id_key`(`parent_id`),
    INDEX `applications_applicant_id_status_idx`(`applicant_id`, `status`),
    INDEX `applications_department_id_status_idx`(`department_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `travel_requests` (
    `application_id` BIGINT NOT NULL,
    `origin` VARCHAR(100) NOT NULL,
    `destination` VARCHAR(100) NOT NULL,
    `start_time` DATETIME(3) NOT NULL,
    `end_time` DATETIME(3) NOT NULL,
    `purpose` TEXT NOT NULL,
    `companions` VARCHAR(500) NULL,
    `transport` VARCHAR(50) NULL,
    `budget_cents` BIGINT NOT NULL,
    `duration_days` INTEGER NOT NULL,
    `duration_basis` VARCHAR(20) NOT NULL,

    PRIMARY KEY (`application_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `process_instances` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `application_id` BIGINT NOT NULL,
    `status` ENUM('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN') NOT NULL,
    `started_at` DATETIME(3) NOT NULL,
    `finished_at` DATETIME(3) NULL,

    UNIQUE INDEX `process_instances_application_id_key`(`application_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `process_instance_nodes` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `process_instance_id` BIGINT NOT NULL,
    `seq` INTEGER NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `merge_rule` ENUM('SINGLE', 'ANY') NOT NULL,
    `status` ENUM('WAITING', 'PENDING', 'APPROVED', 'REJECTED', 'SKIPPED') NOT NULL DEFAULT 'WAITING',
    `activated_at` DATETIME(3) NULL,
    `acted_at` DATETIME(3) NULL,

    UNIQUE INDEX `process_instance_nodes_process_instance_id_seq_key`(`process_instance_id`, `seq`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `process_instance_assignments` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `node_id` BIGINT NOT NULL,
    `assignee_user_id` BIGINT NOT NULL,
    `assignee_name` VARCHAR(50) NOT NULL,
    `status` ENUM('WAITING', 'PENDING', 'APPROVED', 'REJECTED', 'SKIPPED') NOT NULL DEFAULT 'WAITING',
    `comment` VARCHAR(500) NULL,
    `acted_at` DATETIME(3) NULL,

    INDEX `process_instance_assignments_assignee_user_id_status_idx`(`assignee_user_id`, `status`),
    UNIQUE INDEX `process_instance_assignments_node_id_assignee_user_id_key`(`node_id`, `assignee_user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `approval_records` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `application_id` BIGINT NOT NULL,
    `version_no` INTEGER NOT NULL,
    `node_seq` INTEGER NULL,
    `actor_id` BIGINT NOT NULL,
    `actor_name` VARCHAR(50) NOT NULL,
    `action` VARCHAR(20) NOT NULL,
    `comment` VARCHAR(500) NULL,
    `result` ENUM('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN') NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `approval_records_application_id_id_idx`(`application_id`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notifications` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT NOT NULL,
    `type` VARCHAR(30) NOT NULL,
    `title` VARCHAR(100) NOT NULL,
    `application_id` BIGINT NOT NULL,
    `event_key` VARCHAR(100) NOT NULL,
    `is_read` BOOLEAN NOT NULL DEFAULT false,
    `read_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `notifications_user_id_is_read_id_idx`(`user_id`, `is_read`, `id`),
    UNIQUE INDEX `notifications_user_id_event_key_key`(`user_id`, `event_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `system_configs` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `key` VARCHAR(50) NOT NULL,
    `value` VARCHAR(255) NOT NULL,
    `description` VARCHAR(255) NULL,
    `updated_by` BIGINT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `system_configs_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `applications` ADD CONSTRAINT `applications_applicant_id_fkey` FOREIGN KEY (`applicant_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `applications` ADD CONSTRAINT `applications_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `applications` ADD CONSTRAINT `applications_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `applications`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `travel_requests` ADD CONSTRAINT `travel_requests_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `process_instances` ADD CONSTRAINT `process_instances_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `process_instance_nodes` ADD CONSTRAINT `process_instance_nodes_process_instance_id_fkey` FOREIGN KEY (`process_instance_id`) REFERENCES `process_instances`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `process_instance_assignments` ADD CONSTRAINT `process_instance_assignments_node_id_fkey` FOREIGN KEY (`node_id`) REFERENCES `process_instance_nodes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `process_instance_assignments` ADD CONSTRAINT `process_instance_assignments_assignee_user_id_fkey` FOREIGN KEY (`assignee_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `approval_records` ADD CONSTRAINT `approval_records_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `approval_records` ADD CONSTRAINT `approval_records_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_application_id_fkey` FOREIGN KEY (`application_id`) REFERENCES `applications`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `system_configs` ADD CONSTRAINT `system_configs_updated_by_fkey` FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
