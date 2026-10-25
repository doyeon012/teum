import { Module } from '@nestjs/common';
import { CategoriesController } from './categories.controller.js';
import { CategoriesService } from './categories.service.js';

// timetables 와 같은 층(코드설계 2장). 가입 때 기본 11개 복사는 auth 가 seedDefaultCategories 함수를 직접 부른다(DI 아님).
@Module({ controllers: [CategoriesController], providers: [CategoriesService], exports: [CategoriesService] })
export class CategoriesModule {}
