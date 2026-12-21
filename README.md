# Matthew Newman | Portfolio

Personal portfolio for Matthew Newman, a live audio engineer and creative arts production student.

[View the website](https://matthew.newmanfamily.net/)

## Site files

- `_pages/` - main pages, including Backstage.
- `_projects/` - project descriptions, case studies, and redirects from previous project URLs.
- `_data/cv.yml` - the résumé displayed on the site.
- `_layouts/` and `_includes/` - page templates.
- `assets/css/signal-path.scss` - portfolio and Backstage styling.
- `assets/js/backstage.js` and `assets/js/backstage-games.js` - interactive mixer and audio games.
- `_config.yml` - Jekyll configuration.
- `CNAME` - custom domain.

## Local development

Use Ruby 3.2, Bundler, ImageMagick, Python with Jupyter, and Node.js. Install the dependencies with `bundle install` and `npm ci`.

```sh
bundle exec jekyll serve
npx prettier . --check
```

GitHub Actions builds and deploys the site from the `master` branch. The generated `gh-pages` branch is managed by the deployment workflow.

Built with Jekyll, originally based on the [al-folio theme](https://github.com/alshedivat/al-folio). The original [MIT license](LICENSE) is retained.
