from database import Base, engine
import models

Base.metadata.create_all(bind=engine)

print("ItemTrace database tables created successfully!")
