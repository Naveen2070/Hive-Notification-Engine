import { Injectable } from '@nestjs/common';
import { ITemplateRenderer } from '../interfaces/template-renderer.interface';
import { create } from 'handlebars';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class TemplateService implements ITemplateRenderer {
  private readonly templateCache = new Map<
    string,
    HandlebarsTemplateDelegate
  >();
  private readonly hbs = create();

  constructor() {
    this.registerPartials();
    this.registerHelpers();
  }

  async render(
    templateCode: string,
    variables: Record<string, string>,
  ): Promise<string> {
    const template = await this.getTemplate(templateCode);
    return template(variables);
  }

  private async getTemplate(code: string): Promise<HandlebarsTemplateDelegate> {
    if (this.templateCache.has(code)) {
      return this.templateCache.get(code)!;
    }
    const templatePath = path.join(__dirname, '..', 'templates', `${code}.hbs`);
    const templateSource = fs.readFileSync(templatePath, 'utf-8');
    const template = this.hbs.compile(templateSource);
    this.templateCache.set(code, template);
    return template;
  }

  private registerPartials(): void {
    const partialsDir = path.join(__dirname, '..', 'templates', 'layouts');
    if (fs.existsSync(partialsDir)) {
      fs.readdirSync(partialsDir).forEach((file) => {
        if (file.endsWith('.hbs')) {
          const name = file.replace('.hbs', '');
          const source = fs.readFileSync(path.join(partialsDir, file), 'utf-8');
          this.hbs.registerPartial(name, source);
        }
      });
    }
  }

  private registerHelpers(): void {
    this.hbs.registerHelper('ifEquals', function (arg1, arg2, options) {
      return arg1 == arg2 ? options.fn(this) : options.inverse(this);
    });
  }
}
