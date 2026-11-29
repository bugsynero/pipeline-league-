import Image from 'next/image'
import { Images } from 'lucide-react'

export function ContentImageGallery({ images = [], legacyImage, label }: { images?: string[]; legacyImage?: string; label: string }) {
  const gallery = [...new Set([...images, ...(legacyImage ? [legacyImage] : [])].filter(value => typeof value === 'string' && value.startsWith('https://')))].slice(0, 12)
  if (!gallery.length) return null
  return <div className="content-image-gallery" aria-label={label}>
    {gallery.map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer" className="content-image-gallery-item" aria-label={'Open ' + label + ' photo ' + (index + 1)}>
      <Image src={url} alt={label + ' photo ' + (index + 1)} fill sizes="(max-width: 640px) 44vw, (max-width: 1000px) 30vw, 240px" unoptimized/>
      <span><Images/> {index + 1}/{gallery.length}</span>
    </a>)}
  </div>
}
