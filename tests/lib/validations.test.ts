import { describe, it, expect } from 'vitest';
import {
    createCourseSchema,
    updateCourseSchema,
    updateUserSchema,
    updatePaymentSchema,
    createBundleSchema,
    createTagSchema,
    createLessonSchema,
    validateBody,
} from '@/lib/validations/admin';

describe('Admin Validation Schemas', () => {

    describe('createCourseSchema', () => {
        it('should accept valid course data', () => {
            const result = createCourseSchema.safeParse({
                title: 'React Fundamentals',
                description: 'Learn React from scratch',
                price: '1990',
                status: 'draft',
            });
            expect(result.success).toBe(true);
        });

        it('should reject empty title', () => {
            const result = createCourseSchema.safeParse({ title: '' });
            expect(result.success).toBe(false);
        });

        it('should reject missing title', () => {
            const result = createCourseSchema.safeParse({ description: 'No title' });
            expect(result.success).toBe(false);
        });

        it('should reject invalid status', () => {
            const result = createCourseSchema.safeParse({
                title: 'Test',
                status: 'invalid_status',
            });
            expect(result.success).toBe(false);
        });

        it('should accept price as number or string', () => {
            expect(createCourseSchema.safeParse({ title: 'Test', price: 1990 }).success).toBe(true);
            expect(createCourseSchema.safeParse({ title: 'Test', price: '1990' }).success).toBe(true);
            expect(createCourseSchema.safeParse({ title: 'Test', price: 0 }).success).toBe(true);
            expect(createCourseSchema.safeParse({ title: 'Test', price: '0' }).success).toBe(true);
            expect(createCourseSchema.safeParse({ title: 'Test', price: '' }).success).toBe(true);
        });

        it.each([-1, '-100', 'abc', 100_000_000, '999999999.99', Number.NaN, Number.POSITIVE_INFINITY])(
            'should reject invalid, negative, or overflowing course price %j',
            (price) => {
                const result = createCourseSchema.safeParse({ title: 'Test', price });
                expect(result.success).toBe(false);
            },
        );

        it('should accept empty thumbnailUrl', () => {
            const result = createCourseSchema.safeParse({ title: 'Test', thumbnailUrl: '' });
            expect(result.success).toBe(true);
        });

        it('should reject title longer than 255 chars', () => {
            const result = createCourseSchema.safeParse({ title: 'x'.repeat(256) });
            expect(result.success).toBe(false);
        });
    });

    describe('updateCourseSchema', () => {
        it('should accept partial update (only title)', () => {
            const result = updateCourseSchema.safeParse({ title: 'New Title' });
            expect(result.success).toBe(true);
        });

        it('should accept empty object (no changes)', () => {
            const result = updateCourseSchema.safeParse({});
            expect(result.success).toBe(true);
        });

        it('should accept promoPrice field and clear empty string to null', () => {
            const parsedNum = updateCourseSchema.safeParse({ promoPrice: '990' });
            expect(parsedNum.success && parsedNum.data.promoPrice).toBe(990);
            const parsedZero = updateCourseSchema.safeParse({ promoPrice: 0 });
            expect(parsedZero.success && parsedZero.data.promoPrice).toBe(0);
            const parsedEmpty = updateCourseSchema.safeParse({ promoPrice: '' });
            expect(parsedEmpty.success && parsedEmpty.data.promoPrice).toBeNull();
            const parsedNull = updateCourseSchema.safeParse({ promoPrice: null });
            expect(parsedNull.success && parsedNull.data.promoPrice).toBeNull();
        });

        it.each([-1, '-50', 'abc', 100_000_000, Number.NaN])(
            'should reject invalid, negative, or overflowing promoPrice %j',
            (promoPrice) => {
                const result = updateCourseSchema.safeParse({ promoPrice });
                expect(result.success).toBe(false);
            },
        );

        it('should reject lifecycle status changes', () => {
            const result = updateCourseSchema.safeParse({ status: 'archived' });
            expect(result.success).toBe(false);
        });

        // A course whose stored cover predates https CDN URLs must still save: the edit form
        // sends the stored value back on every save, even when only the price changed.
        it.each([
            ['https://cdn.example.com/course.jpg', 'https://cdn.example.com/course.jpg'],
            ['cdn.example.com/course.jpg', 'https://cdn.example.com/course.jpg'],
            ['//cdn.example.com/course.jpg', 'https://cdn.example.com/course.jpg'],
            ['/uploads/course.jpg', '/uploads/course.jpg'],
            ['  https://cdn.example.com/course.jpg  ', 'https://cdn.example.com/course.jpg'],
            ['', ''],
        ])('saves the legacy cover %j as %j', (thumbnailUrl, expected) => {
            const result = updateCourseSchema.safeParse({ price: '2500.00', thumbnailUrl });
            expect(result.success && result.data.thumbnailUrl).toBe(expected);
        });

        it.each(['javascript:alert(1)', 'data:image/png;base64,abc', 'not a url'])(
            'rejects the unusable cover %j with a Thai message that says how to fix it',
            (thumbnailUrl) => {
                const result = updateCourseSchema.safeParse({ thumbnailUrl });
                expect(result.success).toBe(false);
                expect(result.error?.issues[0].message).toContain('กรุณาอัปโหลดรูปใหม่หรือกดลบรูป');
            },
        );

        it('explains an over-long title in Thai', () => {
            const result = updateCourseSchema.safeParse({ title: 'x'.repeat(256) });
            expect(result.error?.issues[0].message).toBe('ชื่อคอร์สยาวเกิน 255 ตัวอักษร');
        });
    });

    describe('updateUserSchema', () => {
        it('should accept valid role change', () => {
            const result = updateUserSchema.safeParse({ role: 'admin' });
            expect(result.success).toBe(true);
        });

        it('should reject invalid role', () => {
            const result = updateUserSchema.safeParse({ role: 'superadmin' });
            expect(result.success).toBe(false);
        });

        it('should accept name update only', () => {
            const result = updateUserSchema.safeParse({ name: 'John Doe' });
            expect(result.success).toBe(true);
        });
    });

    describe('updatePaymentSchema', () => {
        it('should accept valid payment status', () => {
            expect(updatePaymentSchema.safeParse({ status: 'completed' }).success).toBe(true);
            expect(updatePaymentSchema.safeParse({ status: 'refunded' }).success).toBe(true);
        });

        it('should reject invalid payment status', () => {
            expect(updatePaymentSchema.safeParse({ status: 'cancelled' }).success).toBe(false);
        });

        it('should reject missing status', () => {
            expect(updatePaymentSchema.safeParse({}).success).toBe(false);
        });
    });

    describe('createBundleSchema', () => {
        it('should accept valid bundle', () => {
            const result = createBundleSchema.safeParse({
                title: 'Full Stack Bundle',
                price: '4990',
                courseIds: ['course-1', 'course-2'],
            });
            expect(result.success).toBe(true);
        });

        it('should reject bundle with less than 2 courses', () => {
            const result = createBundleSchema.safeParse({
                title: 'Solo Bundle',
                price: '1990',
                courseIds: ['course-1'],
            });
            expect(result.success).toBe(false);
        });

        it('should reject missing courseIds', () => {
            const result = createBundleSchema.safeParse({
                title: 'No Courses',
                price: '1990',
            });
            expect(result.success).toBe(false);
        });

        it('should reject unsafe bundle thumbnailUrl and negative bundle price', () => {
            expect(createBundleSchema.safeParse({
                title: 'Pack',
                price: '1990',
                thumbnailUrl: 'javascript:alert(1)',
                courseIds: ['course-1', 'course-2'],
            }).success).toBe(false);

            expect(createBundleSchema.safeParse({
                title: 'Pack',
                price: -10,
                courseIds: ['course-1', 'course-2'],
            }).success).toBe(false);
        });
    });

    describe('createTagSchema', () => {
        it('should accept valid tag', () => {
            expect(createTagSchema.safeParse({ name: 'React' }).success).toBe(true);
        });

        it('should reject empty tag name', () => {
            expect(createTagSchema.safeParse({ name: '' }).success).toBe(false);
        });

        it('should reject tag name over 100 chars', () => {
            expect(createTagSchema.safeParse({ name: 'x'.repeat(101) }).success).toBe(false);
        });

        it('should trim whitespace', () => {
            const result = createTagSchema.safeParse({ name: '  React  ' });
            expect(result.success).toBe(true);
            if (result.success) {
                expect(result.data.name).toBe('React');
            }
        });
    });

    describe('createLessonSchema', () => {
        it('should accept valid lesson', () => {
            const result = createLessonSchema.safeParse({
                title: 'Introduction to React',
                content: 'Learn the basics',
                isFreePreview: true,
            });
            expect(result.success).toBe(true);
        });

        it('should reject negative orderIndex', () => {
            const result = createLessonSchema.safeParse({
                title: 'Test',
                orderIndex: -1,
            });
            expect(result.success).toBe(false);
        });
    });

    describe('validateBody helper', () => {
        it('should return success with data on valid input', () => {
            const result = validateBody(createTagSchema, { name: 'React' });
            expect(result.success).toBe(true);
            if (result.success) {
                expect(result.data.name).toBe('React');
            }
        });

        it('should return error message on invalid input', () => {
            const result = validateBody(createTagSchema, { name: '' });
            expect(result.success).toBe(false);
            if (!result.success) {
                expect(result.error).toBeTruthy();
                expect(typeof result.error).toBe('string');
            }
        });

        it('should return error on completely wrong input', () => {
            const result = validateBody(createCourseSchema, { random: 'data' });
            expect(result.success).toBe(false);
        });
    });
});
