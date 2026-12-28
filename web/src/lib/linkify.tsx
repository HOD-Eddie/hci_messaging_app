import { Fragment, type ReactNode } from 'react'

const URL_PATTERN = /(https?:\/\/[^\s<>"']+|mailto:[^\s<>"']+)/gi
const URL_START = /^(https?:\/\/|mailto:)/i

export function LinkifiedText({ text }: { text: string }): ReactNode {
  const parts = text.split(URL_PATTERN)
  return (
    <>
      {parts.map((part, index) => {
        if (!URL_START.test(part)) return <Fragment key={index}>{part}</Fragment>
        const trailingMatch = part.match(/[.,;:!?)\]}]+$/)
        const trailing = trailingMatch?.[0] ?? ''
        const href = trailing ? part.slice(0, -trailing.length) : part
        if (!href) return <Fragment key={index}>{part}</Fragment>
        const isMailto = /^mailto:/i.test(href)
        return (
          <Fragment key={index}>
            <a
              href={href}
              {...(isMailto
                ? {}
                : { target: '_blank', rel: 'noopener noreferrer' })}
            >
              {href}
            </a>
            {trailing}
          </Fragment>
        )
      })}
    </>
  )
}
