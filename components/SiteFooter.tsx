interface SiteFooterProps {
  bookCount?: number
  chapterCount?: number
}

const SOCIAL_LINKS = [
  {
    href: 'https://stefan.gift',
    label: 'Website: stefan.gift',
    icon: 'fas fa-globe',
  },
  {
    href: 'https://www.linkedin.com/in/stefan-raimon-baudoin/',
    label: 'LinkedIn',
    icon: 'fab fa-linkedin-in',
  },
  {
    href: 'https://x.com/stefan_physics',
    label: 'X',
    icon: 'fa-brands fa-x-twitter',
  },
  {
    href: 'https://github.com/stefan123-physics',
    label: 'GitHub',
    icon: 'fab fa-github',
  },
] as const

export default function SiteFooter({
  bookCount,
  chapterCount,
}: SiteFooterProps) {
  const year = new Date().getFullYear()

  return (
    <footer
      data-read-aloud-ignore
      className="mt-10 border-t border-beige-300/80 dark:border-brown-700/80 bg-linear-to-b from-transparent to-beige-200/40 dark:to-brown-950/60"
    >
      <div className="max-w-7xl mx-auto px-4 md:px-6 py-10">
        <div className="grid md:grid-cols-2 gap-10">
          <div>
            <h2 className="font-display font-semibold text-lg text-beige-900 dark:text-brown-50 mb-3">
              The Holy Bible Reader
            </h2>

            {bookCount != null && chapterCount != null && (
              <p className="font-sans text-sm text-beige-600 dark:text-brown-400">
                World English Bible · {bookCount} Books · {chapterCount} Chapters
              </p>
            )}
          </div>

          <div>
            <h2 className="font-display font-semibold text-lg text-beige-900 dark:text-brown-50 mb-4">
              Connect
            </h2>

            <ul className="flex gap-4 list-none p-0 m-0">
              {SOCIAL_LINKS.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center w-8 h-8 text-xl text-beige-600 hover:text-beige-900 dark:text-brown-400 dark:hover:text-brown-50 transition-colors duration-200"
                  >
                    <i className={link.icon} aria-hidden="true" />
                    <span className="sr-only">{link.label}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="border-t border-beige-300/80 dark:border-brown-700/80 mt-8 pt-8 text-center">
          <p className="font-sans text-sm text-beige-600 dark:text-brown-400">
            &copy; {year}{' '}
            <a
              href="https://stefan.gift"
              target="_blank"
              rel="noopener noreferrer"
              className="text-beige-800 dark:text-brown-200 hover:underline"
            >
              Stefan
            </a>
            . MIT License.{' '}
            <a
              href="https://stefan.gift/sites/bible/privacy/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-beige-800 dark:text-brown-200 hover:underline"
            >
              Privacy policy
            </a>
          </p>
        </div>
      </div>
    </footer>
  )
}